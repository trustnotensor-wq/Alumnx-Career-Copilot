import type { Pool } from "pg"
import type { Attempt, createGateway } from "@/server/model"
import { sentimentContext } from "@/server/sentiment/context"
import { recordAttempt } from "@/server/usage/ledger"

export { withSimulatedSentiment } from "@/server/sentiment/context"

type Gateway = ReturnType<typeof createGateway>
type Lease = { turn_id: string; lease_id: string }

// Never repeat a possibly billed attempt after a crash. An unused expired
// lease, in contrast, can safely return to the queue up to two times.
const recover = (db: Pool) =>
  db.query(`
    UPDATE sentiment SET
      status=CASE WHEN dispatched_at IS NOT NULL OR failures>=2
        OR created_at<=now()-interval '24 hours' THEN 'unknown' ELSE 'pending' END,
      failures=failures+1, lease_id=NULL, lease_until=NULL
    WHERE (status='running' AND lease_until<=now())
       OR (status IN ('pending','running') AND created_at<=now()-interval '24 hours')
  `)

const claim = async (db: Pool, source: Gateway["source"]) =>
  (
    await db.query<Lease & Parameters<typeof sentimentContext>[0]>(
      `
    WITH candidate AS (
      SELECT s.turn_id FROM sentiment s
      JOIN turns origin ON origin.id=s.turn_id
      WHERE origin.model_source=$1 AND s.status='pending' AND s.due_at<=now()
        AND NOT EXISTS (SELECT 1 FROM sentiment WHERE status='running')
      ORDER BY s.created_at,s.turn_id LIMIT 1 FOR UPDATE OF s SKIP LOCKED
    )
    UPDATE sentiment s SET status='running',lease_id=gen_random_uuid(),
      lease_until=now()+interval '30 seconds'
    FROM candidate c JOIN turns t ON t.id=c.turn_id
    WHERE s.turn_id=c.turn_id
    RETURNING s.turn_id,s.lease_id,left(t.text,512) AS text,
      t.decision->>'intent' AS intent,
      (t.decision->>'clarification' IS NOT NULL) AS clarified,
      (t.decision->>'knowledgeStatus'='unavailable'
        OR t.decision#>>'{jobSearch,status}'='unavailable') AS unavailable,
      (SELECT left(f.text,512) FROM turns f
       WHERE f.thread_id=t.thread_id AND f.model_source=$1 AND f.seq>t.seq AND f.status='completed'
       ORDER BY f.seq LIMIT 1) AS followup
  `,
      [source],
    )
  ).rows[0]

// Fence dispatch and reserve its ledger entry in one statement. The database
// connection returns to the pool before the external call begins.
const reserve = async (db: Pool, lease: Lease, attempt: Attempt) => {
  const admitted = await db.query(
    `
    WITH ready AS (
      UPDATE sentiment s SET dispatched_at=now()
      FROM turns t JOIN threads h ON h.id=t.thread_id
        JOIN guest_sessions g ON g.id=h.owner_id
      WHERE s.turn_id=$1 AND t.id=s.turn_id AND t.status='completed'
        AND g.expires_at>now() AND s.lease_id=$2 AND s.status='running'
        AND s.dispatched_at IS NULL AND s.lease_until>now()
        AND s.created_at>now()-interval '24 hours'
        AND NOT EXISTS (SELECT 1 FROM feedback WHERE turn_id=s.turn_id)
      RETURNING s.turn_id
    )
    INSERT INTO model_attempts(id,turn_id,detail)
    SELECT $3,turn_id,$4 FROM ready
  `,
    [lease.turn_id, lease.lease_id, attempt.id, attempt],
  )
  if (!admitted.rowCount) throw Error("Assessment no longer eligible")
}

const assess = async (
  db: Pool,
  gateway: Gateway,
  item: NonNullable<Awaited<ReturnType<typeof claim>>>,
) => {
  const { turn_id, lease_id } = item
  const settle = recordAttempt(db, turn_id)
  const invoke = gateway({
    turnId: turn_id,
    deadline: Date.now() + 10_000,
    record: (attempt) =>
      attempt.result === "pending"
        ? reserve(db, item, attempt)
        : settle(attempt),
  })
  let value: unknown
  try {
    value = await invoke("sentiment", sentimentContext(item))
  } catch (error) {
    if (
      error instanceof Error &&
      ["Model budget exhausted", "Model capacity"].includes(error.message)
    ) {
      await db.query(
        `
        UPDATE sentiment SET status='pending',lease_id=NULL,lease_until=NULL
        WHERE turn_id=$1 AND lease_id=$2 AND dispatched_at IS NULL
      `,
        [turn_id, lease_id],
      )
      return false
    }
    // Fail closed on uncertain dispatch, including an unrecognized provider result.
  }
  const rating =
    value === "happy" || value === "neutral" || value === "unhappy"
      ? value
      : null
  await db.query(
    `
    UPDATE sentiment SET status=CASE WHEN $3::text IS NULL THEN 'unknown' ELSE 'evaluated' END,
      rating=$3, observed_at=now(),lease_id=NULL,lease_until=NULL
    WHERE turn_id=$1 AND lease_id=$2 AND lease_until>now()
      AND created_at>now()-interval '24 hours'
  `,
    [turn_id, lease_id, rating],
  )
  return true
}

export const drainSentiment = async (
  db: Pool,
  gateway: Gateway,
  stopped = () => false,
) => {
  await recover(db)
  let processed = 0
  while (!stopped()) {
    const item = await claim(db, gateway.source)
    if (!item || !(await assess(db, gateway, item))) break
    processed++
  }
  return processed
}

export const startSentiment = (db: Pool, gateway: Gateway) => {
  let running = false
  let stopped = false
  const wake = async () => {
    if (running || stopped) return
    running = true
    try {
      await drainSentiment(db, gateway, () => stopped)
    } catch {
      console.warn(
        "Sentiment polling interrupted. The next poll will check expired leases.",
      )
    } finally {
      running = false
    }
  }
  const timer = setInterval(wake, 15_000)
  timer.unref()
  void wake()
  return () => {
    stopped = true
    clearInterval(timer)
  }
}
