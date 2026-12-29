import { setTimeout as sleep } from "node:timers/promises"
import type { Pool } from "pg"
import type { createGateway } from "@/server/model"
import { drainSentiment } from "@/server/sentiment"

type Defer = (work: () => Promise<void>) => void
type Gateway = ReturnType<typeof createGateway>

// Use the database clock and its actual grace period. Nothing holds a
// connection, transcript or uploaded file during the wait.
const votingWindow = async (db: Pool, source: Gateway["source"]) => {
  const result = await db.query<{ ms: number }>(
    `
    SELECT ceil(extract(epoch FROM (s.due_at-now()))*1000)::int AS ms
    FROM sentiment s JOIN turns t ON t.id=s.turn_id
    WHERE s.status='pending' AND t.model_source=$1
      AND s.due_at>now() AND s.due_at<=now()+interval '30 seconds'
    ORDER BY s.due_at DESC LIMIT 1`,
    [source],
  )
  return result.rows[0]?.ms
}

export const createSchedule = (
  db: Pool,
  gateway: Gateway,
  wait: (ms: number) => Promise<void> = sleep,
) => {
  let nextWake = 0
  let nextCatchup = 0

  const wake = async (delayed: boolean) => {
    let scheduled = 0
    try {
      if (delayed) {
        const delay = await votingWindow(db, gateway.source)
        if (delay) {
          const due = Date.now() + delay
          if (nextWake >= due) return
          // Batch replies completed within a second on this instance.
          scheduled = nextWake = due + 1000
          await wait(delay + 1000)
        }
      }
      // Bound each callback even if other instances keep adding work. One
      // assessment can still run up to its own ten-second model deadline.
      const until = Date.now() + 30_000
      let remaining = 8
      await drainSentiment(
        db,
        gateway,
        () => remaining-- <= 0 || Date.now() >= until,
      )
    } catch {
      console.warn(
        "Sentiment check interrupted. Later traffic will recheck pending work.",
      )
    } finally {
      if (nextWake === scheduled) nextWake = 0
    }
  }
  return (request: Request, response: Response, defer: Defer) => {
    if (response.status !== 200) return
    const { pathname } = new URL(request.url)
    if (
      request.method === "POST" &&
      /^\/api\/(?:threads\/[^/]+\/turns|v1\/(?:messages|attachments))$/.test(
        pathname,
      )
    )
      defer(() => wake(true))
    else if (
      request.method === "GET" &&
      /^\/api\/threads\/[^/]+$/.test(pathname) &&
      Date.now() >= nextCatchup
    ) {
      nextCatchup = Date.now() + 15_000
      defer(() => wake(false))
    }
  }
}

export const workerMode = (env: Record<string, string | undefined>) =>
  !env.DATABASE_URL ||
  env.NODE_ENV === "test" ||
  env.NEXT_PHASE === "phase-production-build"
    ? "off"
    : env.VERCEL === "1"
      ? "after"
      : "interval"
