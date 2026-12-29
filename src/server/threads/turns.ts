import { shortlist, explainSaved } from "@/server/jobs/shortlist"
import { parseResume } from "@/server/profile/parser"
import { revise } from "@/server/profile/revision"
import type { Attachment } from "@/server/profile/upload"
import type { RoleQuery } from "@/server/jobs/query"
import { searchJobs, type JobsClient } from "@/server/jobs/search"
import { createKnowledge } from "@/server/knowledge"
import {
  developmentAdapter,
  developmentTools,
  routeTurn,
  type Tools,
} from "@/server/agent"
import { createGateway, type Adapter } from "@/server/model"
import { attemptList, recordAttempt } from "@/server/usage/ledger"
import type { Pool, PoolClient } from "pg"
import { z } from "zod"

export const submission = z.strictObject({
  requestId: z.uuid(),
  text: z
    .string()
    .max(4000)
    .refine((value) => !!value.trim() && !value.includes("\0")),
})
type Input = z.infer<typeof submission> & { attachment?: Attachment }
type Profile = Awaited<ReturnType<typeof revise>>["profile"]
type Reservation = Input & {
  id: string
  threadId: string
  version: number
  profile?: Profile
  nextRevision: number
  recent: string[]
  selectionId?: string
  cards: string[]
  awaitingRole: boolean
  lastSearch: RoleQuery | null
  deadline: number
}
type Decision = Awaited<ReturnType<typeof routeTurn>>
export type Coordinator = (
  turn: Reservation & {
    explainSavedCard: Tools["explain"]
    knowledge: ReturnType<typeof createKnowledge>
    record: ReturnType<typeof recordAttempt>
  },
) => Promise<string | Decision | Awaited<ReturnType<typeof revise>>>

export const createCoordinator = (
  adapter: Adapter,
  tools?: Tools,
  jobs?: JobsClient,
): Coordinator => {
  const gateway = createGateway(adapter)
  return async ({
    id,
    deadline,
    record,
    text,
    recent,
    cards,
    awaitingRole,
    lastSearch,
    knowledge,
    explainSavedCard,
    attachment,
    profile,
    nextRevision,
  }) => {
    const invoke = gateway({ turnId: id, deadline, record })
    if (attachment)
      return revise(await parseResume(attachment.file), nextRevision, invoke)
    return routeTurn(
      { text, recent, cards, awaitingRole },
      invoke,
      tools ?? {
        ...developmentTools,
        explain: profile ? explainSavedCard : developmentTools.explain,
        program: await knowledge(recent),
        search: jobs
          ? (text) =>
              profile
                ? shortlist(jobs, text, deadline, lastSearch, profile)
                : searchJobs(jobs, text, deadline, lastSearch)
          : developmentTools.search,
      },
    )
  }
}

const catalogs = new WeakMap<Pool, ReturnType<typeof createKnowledge>>()
const knowledgeFor = (db: Pool) => {
  const catalog = catalogs.get(db) ?? createKnowledge(db)
  catalogs.set(db, catalog)
  return catalog
}

export const developmentReply = createCoordinator(developmentAdapter)

const receipt = `(COALESCE(decision,'{}'::jsonb) || jsonb_build_object('id',id,'requestId',request_id,'text',text,
  'status',CASE WHEN status='pending' AND deadline<=clock_timestamp() THEN 'expired' ELSE status END,
  'reply',reply,'createdAt',created_at) || ${attemptList})`

export const history = async (db: Pool, owner: string, id: string) => {
  const thread = (
    await db.query(
      `SELECT id,version, (SELECT decision->'profile' FROM turns WHERE thread_id=threads.id AND status='completed' AND decision ? 'profile' ORDER BY seq DESC LIMIT 1) AS profile, ARRAY(
    SELECT ${receipt} FROM turns WHERE thread_id=threads.id ORDER BY seq
  ) AS turns FROM threads WHERE owner_id=$1 AND id=$2`,
      [owner, id],
    )
  ).rows[0]
  if (thread?.profile === null) delete thread.profile
  return thread
}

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
        `SELECT attachment_digest, ${receipt} AS turn FROM turns WHERE thread_id=$1 AND request_id=$2`,
        [threadId, input.requestId],
      )
    ).rows[0]
    if (prior)
      return prior.turn.text === input.text &&
        prior.attachment_digest === (input.attachment?.digest ?? null)
        ? { status: 200, data: prior.turn }
        : { status: 409, data: { error: "Request ID already used" } }
    // Serialize only the count-and-reserve step, across pool connections.
    await client.query("SELECT pg_advisory_xact_lock(73003)")
    const capacity = await client.query(
      `SELECT count(*) >= 8 OR count(*) FILTER (WHERE owner_id=$1) >= 2 AS full
       FROM turns JOIN threads ON threads.id=turns.thread_id
       WHERE status='pending' AND deadline>clock_timestamp()`,
      [owner],
    )
    if (capacity.rows[0].full)
      return { status: 429, data: { error: "Chat busy. Try again shortly." } }
    const inserted = await client.query(
      `INSERT INTO turns(thread_id,request_id,text,base_version,deadline,attachment_digest)
      VALUES($1,$2,$3,$4,clock_timestamp()+$5 * interval '1 millisecond',$6)
      ON CONFLICT (thread_id) WHERE status='pending' DO NOTHING RETURNING id,deadline`,
      [
        threadId,
        input.requestId,
        input.text,
        thread.version,
        leaseMs,
        input.attachment?.digest,
      ],
    )
    if (!inserted.rowCount)
      return {
        status: 429,
        data: { error: "Conversation busy. Try again shortly." },
      }
    const context = await client.query<{
      profile: Profile | null
      recent: string[]
      selection: { id: string; cards: string[] } | null
      awaiting: boolean | null
      query: RoleQuery | null
    }>(
      `WITH latest AS (
         SELECT seq, decision->'profile' AS profile FROM turns
         WHERE thread_id=$1 AND status='completed' AND decision ? 'profile'
         ORDER BY seq DESC LIMIT 1
       ), active AS NOT MATERIALIZED (
         SELECT id, seq, text, decision FROM turns
         WHERE thread_id=$1 AND status='completed'
         AND seq > COALESCE((SELECT seq FROM latest), 0)
       )
       SELECT (SELECT profile FROM latest) AS profile, ARRAY(
         SELECT text FROM active
         ORDER BY seq DESC LIMIT 3
       ) AS recent, (
         SELECT jsonb_build_object('id', id, 'cards', decision->'cards') FROM active
         WHERE decision->>'intent' IN ('search','refine')
         AND decision->>'clarification' IS NULL
         AND COALESCE(decision#>>'{jobSearch,status}','found') IN ('found','empty','filtered')
         ORDER BY seq DESC LIMIT 1
       ) AS selection, (
         SELECT decision->>'intent'='search' AND decision->>'clarification' IS NOT NULL
         FROM active ORDER BY seq DESC LIMIT 1
       ) AS awaiting, (
         SELECT decision#>'{jobSearch,query}' FROM active
         WHERE decision ? 'jobSearch' ORDER BY seq DESC LIMIT 1
       ) AS query`,
      [threadId],
    )
    const { recent, selection } = context.rows[0]
    return {
      ...input,
      profile: context.rows[0].profile ?? undefined,
      nextRevision: (context.rows[0].profile?.revision ?? 0) + 1,
      recent: recent.reverse(),
      selectionId: selection?.id,
      cards: selection?.cards ?? [],
      awaitingRole: context.rows[0].awaiting ?? false,
      lastSearch: context.rows[0].query,
      id: inserted.rows[0].id,
      deadline: inserted.rows[0].deadline.getTime(),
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
  const outcome = await coordinate({
    ...turn,
    explainSavedCard: async (card) => {
      const saved = await db.query(
        "SELECT decision FROM turns WHERE id=$1 AND thread_id=$2 AND status='completed'",
        [turn.selectionId, threadId],
      )
      return explainSaved(
        saved.rows[0]?.decision,
        card,
        turn.profile?.revision,
        turn.text,
      )
    },
    knowledge: knowledgeFor(db),
    record: recordAttempt(db, turn.id),
  }).catch(() => null)
  const { reply, ...decision } =
    typeof outcome === "string" || !outcome
      ? { reply: outcome, ...(input.attachment && { intent: "profile" }) }
      : outcome
  return transaction(db, async (client) => {
    const current = await lock(client, owner, threadId)
    if (!current) return unavailable
    const result = await client.query(
      `UPDATE turns SET reply=$1,decision=$5,
      status=CASE WHEN $1::text IS NULL THEN 'failed' ELSE 'completed' END
      WHERE id=$2 AND thread_id=$3 AND base_version=$4 AND status='pending'
      AND deadline>clock_timestamp() RETURNING ${receipt} AS turn`,
      [reply, turn.id, threadId, current.version, decision],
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
