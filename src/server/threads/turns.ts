import type { Pool, PoolClient } from "pg"
import { z } from "zod"

export const submission = z.strictObject({
  requestId: z.uuid(),
  text: z
    .string()
    .max(4000)
    .refine((value) => !!value.trim() && !value.includes("\0")),
})
type Input = z.infer<typeof submission>
type Reservation = Input & { id: string; threadId: string; version: number }
export type Coordinator = (turn: Reservation) => Promise<string>
export const developmentReply: Coordinator = async () =>
  "Development reply · Your message is saved. Live career advice isn’t connected yet."

const receipt = `json_build_object('id',id,'requestId',request_id,'text',text,
  'status',CASE WHEN status='pending' AND deadline<=clock_timestamp() THEN 'expired' ELSE status END,
  'reply',reply,'createdAt',created_at)`

export const history = async (db: Pool, owner: string, id: string) =>
  (
    await db.query(
      `SELECT id,version, ARRAY(
    SELECT ${receipt} FROM turns WHERE thread_id=threads.id ORDER BY seq
  ) AS turns FROM threads WHERE owner_id=$1 AND id=$2`,
      [owner, id],
    )
  ).rows[0]

const transaction = async <T>(
  db: Pool,
  work: (client: PoolClient) => Promise<T>,
) => {
  const client = await db.connect()
  try {
    await client.query("BEGIN")
    const result = await work(client)
    await client.query("COMMIT")
    return result
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
}

const lock = async (client: PoolClient, owner: string, id: string) =>
  (
    await client.query(
      "SELECT version FROM threads WHERE id=$1 AND owner_id=$2 FOR UPDATE",
      [id, owner],
    )
  ).rows[0]

const unavailable = { status: 404, data: { error: "Conversation unavailable" } }
const stale = { status: 409, data: { error: "Turn expired" } }
type Outcome = { status: number; data: unknown }

const reserve = (
  db: Pool,
  owner: string,
  threadId: string,
  input: Input,
  leaseMs: number,
) =>
  transaction<Outcome | Reservation>(db, async (client) => {
    const thread = await lock(client, owner, threadId)
    if (!thread) return unavailable
    await client.query(
      "UPDATE turns SET status='expired' WHERE thread_id=$1 AND status='pending' AND deadline<=clock_timestamp()",
      [threadId],
    )
    const prior = (
      await client.query(
        `SELECT ${receipt} AS turn FROM turns WHERE thread_id=$1 AND request_id=$2`,
        [threadId, input.requestId],
      )
    ).rows[0]?.turn
    if (prior)
      return prior.text === input.text
        ? { status: 200, data: prior }
        : { status: 409, data: { error: "Request ID already used" } }
    const inserted = await client.query(
      `INSERT INTO turns(thread_id,request_id,text,base_version,deadline)
      VALUES($1,$2,$3,$4,clock_timestamp()+$5 * interval '1 millisecond')
      ON CONFLICT (thread_id) WHERE status='pending' DO NOTHING RETURNING id`,
      [threadId, input.requestId, input.text, thread.version, leaseMs],
    )
    if (!inserted.rowCount)
      return {
        status: 429,
        data: { error: "Conversation busy. Try again shortly." },
      }
    return {
      ...input,
      id: inserted.rows[0].id,
      threadId,
      version: thread.version,
    }
  })

export const submit = async (
  db: Pool,
  owner: string,
  threadId: string,
  input: Input,
  coordinate: Coordinator,
  leaseMs: number,
): Promise<Outcome> => {
  const turn = await reserve(db, owner, threadId, input, leaseMs)
  if ("status" in turn) return turn
  const reply = await coordinate(turn).catch(() => null)
  return transaction(db, async (client) => {
    const current = await lock(client, owner, threadId)
    if (!current) return unavailable
    const result = await client.query(
      `UPDATE turns SET reply=$1,
      status=CASE WHEN $1::text IS NULL THEN 'failed' ELSE 'completed' END
      WHERE id=$2 AND thread_id=$3 AND base_version=$4 AND status='pending'
      AND deadline>clock_timestamp() RETURNING ${receipt} AS turn`,
      [reply, turn.id, threadId, current.version],
    )
    if (!result.rowCount) return stale
    if (reply !== null)
      await client.query(
        `UPDATE threads SET version=version+1,updated_at=clock_timestamp(),
        title=CASE WHEN version=0 THEN left($2,64) ELSE title END WHERE id=$1`,
        [threadId, input.text],
      )
    return { status: 200, data: result.rows[0].turn }
  })
}
