import { learningRequest } from "@/server/agent/learning-request"
import { learningTurn, type LearningScope } from "@/server/agent/learning"
import { lessonLookup } from "@/server/knowledge/lessons"
import { rankJobs } from "@/server/jobs/rank"
import { preferenceCommand } from "@/server/jobs/preference-command"
import {
  savedPool,
  clarifyChange,
  preferenceTurn,
  type Preferences,
} from "@/server/jobs/preferences"
import { shortlist, explainSaved } from "@/server/jobs/shortlist"
import { ParserError, parseResume } from "@/server/profile/parser"
import { NotResumeError, revise } from "@/server/profile/revision"
import type { Attachment } from "@/server/profile/upload"
import {
  mentionsSalary,
  resolveQuery,
  roleQuery,
  salaryPrompt,
  type RoleQuery,
} from "@/server/jobs/query"
import { JobsError } from "@/server/jobs/mcp"
import { searchJobs, type JobsClient } from "@/server/jobs/search"
import { selectEvidence } from "@/server/knowledge/select-evidence"
import { createKnowledge } from "@/server/knowledge"
import {
  redact,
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
  preferences?: Preferences
  learning?: LearningScope
  selectionId?: string
  cards: string[]
  awaitingRole: boolean
  lastSearch: RoleQuery | null
  deadline: number
}
type Decision =
  | NonNullable<Awaited<ReturnType<typeof learningTurn>>>
  | Awaited<ReturnType<typeof routeTurn>>
  | ReturnType<typeof preferenceTurn>
type ToolEvent = { tool: string; result: string; ms: number }
export type Coordinator = (
  turn: Reservation & {
    trace?: ToolEvent[]
    admitSearch?: (event: ToolEvent, until: number) => Promise<boolean>
    lessons: (skills: string[]) => ReturnType<typeof lessonLookup>
    loadSource: () => Promise<Awaited<ReturnType<typeof shortlist>> | undefined>
    explainSavedCard: Tools["explain"]
    knowledge: ReturnType<typeof createKnowledge>
    record: ReturnType<typeof recordAttempt>
  },
) => Promise<string | Decision | Awaited<ReturnType<typeof revise>>>

export const createCoordinator = (
  adapter: Adapter,
  tools?: Tools,
  client?: JobsClient,
  gateway = createGateway(adapter),
): Coordinator => {
  const coordinate: Coordinator = async ({
    trace,
    admitSearch,
    lessons,
    learning,
    selectionId,
    loadSource,
    preferences,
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
    if (attachment) {
      try {
        return await revise(
          await parseResume(attachment.file),
          nextRevision,
          invoke,
        )
      } catch (error) {
        if (error instanceof NotResumeError) return error.message
        if (error instanceof ParserError && error.status === 415)
          return "I can’t read this attachment as a résumé. Please attach a PDF, DOC or DOCX résumé."
        throw error
      }
    }
    if (
      /^refresh(?: (?:jobs|search|results))? (?:using|with|from) (?:my |the )?(?:original|full) (?:resume|résumé|cv)(?: text)?[.!]?$/i.test(
        text.trim(),
      )
    )
      return clarifyChange(
        "The original file and full text were discarded. Upload the résumé again to extract fresh evidence, or say “Refresh” to search with saved facts.",
      )
    const question = !tools && learningRequest(text, !!learning)
    if (question) {
      const answer = await learningTurn(question, {
        profile,
        preferences,
        selectionId,
        learning,
        text,
        cards,
        loadSource,
        lessons,
      })
      if (answer) return answer
    }
    const command = !tools && preferenceCommand(text)
    if (
      !tools &&
      !command &&
      (/^what(?: would change| happens)? if\b.*\b(jobs?|roles?|remote|hybrid|office|location|city|search|filter|include|only)\b/i.test(
        text.trim(),
      ) ||
        /^(?:keep only|show me only|filter\b|refine\b)/i.test(text.trim()))
    )
      return clarifyChange(
        "Which one filter should I preview? Try “What if I include Hyderabad?”",
      )
    if (command) {
      const source = await loadSource()
      if (
        !preferences &&
        command.kind === "edit" &&
        !command.preview &&
        command.action === "only" &&
        command.field === "city"
      ) {
        const reply = `Which role or skill should I look for in ${command.value}?`
        return {
          intent: "search" as const,
          reply,
          clarification: reply,
          cards: [],
          evidence: [],
        }
      }
      if (!preferences || !profile || !source?.snapshot)
        return clarifyChange(
          "I need a current shortlist first. Which role or skill should I search for?",
        )
      return preferenceTurn(command, preferences, source, profile)
    }
    const prior = recent.at(-1) ?? ""
    const pending = awaitingRole && preferenceCommand(prior)
    const target = pending && roleQuery(text)
    let filters =
      target &&
      pending &&
      pending.kind === "edit" &&
      pending.field === "city" &&
      pending.action === "only" &&
      !pending.preview
        ? {
            ...lastSearch,
            keyword: target.keyword,
            city: pending.value,
            mode: lastSearch?.mode ?? null,
          }
        : lastSearch
    if (
      awaitingRole &&
      mentionsSalary(prior) &&
      roleQuery(text)?.keyword === text.trim()
    ) {
      // Only supply the missing role. All previously stated constraints
      // must parse together before either search can run.
      const combined = resolveQuery(text.trim() + " " + prior, lastSearch)
      if (!combined?.salary || combined.keyword !== text.trim())
        return clarifyChange(salaryPrompt)
      filters = combined
    }
    const jobs: JobsClient | undefined = client && (async (method, args, until) => {
      const start = Date.now()
      const event = { tool: method, result: "pending", ms: 0 }
      trace?.push(event)
      try {
        if (admitSearch && !(await admitSearch(event, until)))
          throw new JobsError("busy")
        const data = await client(method, args, until)
        event.result = "received"
        return data
      } catch (error) {
        event.result = error instanceof JobsError ? error.code : "failed"
        throw error
      } finally {
        event.ms = Date.now() - start
      }
    })
    const routed = await routeTurn(
      {
        text,
        recent,
        cards,
        awaitingRole,
        selectedId: preferences?.selectedId,
      },
      invoke,
      tools ?? {
        ...developmentTools,
        explain: profile
          ? explainSavedCard
          : async () => ({
              reply:
                "Attach a résumé so I can compare your experience against this listing.",
            }),
        program: async (question) => {
          const ask = await knowledge(recent)
          // A fully masked question leaves no basis for choosing a source.
          // Only an exact local retrieval can supply an answer in that case.
          if (adapter.source !== "measured" || redact(question) === "[private]")
            return ask(question)
          let reviewed = false
          const answer = await ask(question, async (rows, previous) => {
            reviewed = true
            const sections = rows.map(({ id, heading, body }) => ({
              id,
              heading,
              excerpt: body,
            }))
            const request = {
              question: redact(question),
              previous: redact(previous).slice(0, 240),
              sections,
            }
            while (
              sections.length &&
              Buffer.byteLength(JSON.stringify(request)) > 16384
            )
              sections.pop()
            if (!sections.length) return []
            const choice = await invoke(
              "answering",
              JSON.stringify(request),
            ).catch(() => null)
            return Array.isArray(choice) &&
              choice.every((id) => sections.some((row) => row.id === id))
              ? choice
              : []
          })
          return reviewed ? answer : selectEvidence(answer, question, invoke)
        },
        search: jobs
          ? (text) =>
              profile
                ? shortlist(jobs, text, deadline, filters, profile)
                : searchJobs(jobs, text, deadline, filters)
          : developmentTools.search,
      },
    )
    if (!tools && routed.intent === "refine")
      return clarifyChange("Which one city or work mode should I change?")
    return routed
  }
  return Object.assign(coordinate,{source:adapter.source})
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
    SELECT ${receipt} || COALESCE((SELECT jsonb_build_object('rating',rating)
      FROM feedback WHERE turn_id=turns.id),'{}'::jsonb)
    FROM turns WHERE thread_id=threads.id ORDER BY seq
  ) AS turns FROM threads WHERE owner_id=$1 AND id=$2`,
      [owner, id],
    )
  ).rows[0]
  if (thread?.profile === null) delete thread.profile
  return thread
}

export const transaction = async <T>(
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

// Bound both lock waits by one reservation budget, including pool acquisition.
// Transaction-local settings disappear on commit or rollback.
const limitWait = async (client: PoolClient, until: number) => {
  const remaining = until - Date.now()
  if (remaining <= 0) throw Error("Database deadline exceeded")
  await client.query("SELECT set_config('statement_timeout', $1, true)", [String(remaining)])
}

// A pending tool trace leases one slot per search across function instances.
// Only the method and outcome are recorded. The turn's commit or deadline
// releases its slots, including after a worker stops unexpectedly.
const searchAdmission = (db: Pool, id: string) =>
  async (event: ToolEvent, until: number) => {
    const end = Math.min(until, Date.now() + 500)
    return transaction(db, async (client) => {
      await limitWait(client, end)
      await client.query("SELECT pg_advisory_xact_lock(73004)")
      await limitWait(client, end)
      const claimed = await client.query(
        `UPDATE turns SET tool_trace=COALESCE(tool_trace,'[]'::jsonb) || $2::jsonb
         WHERE id=$1 AND status='pending' AND deadline>clock_timestamp()
         AND (SELECT COALESCE(sum(jsonb_array_length(tool_trace)),0)
              FROM turns WHERE status='pending' AND deadline>clock_timestamp()) < 4`,
        [id, JSON.stringify([event])],
      )
      return claimed.rowCount === 1
    })
  }

const reserve = (
  db: Pool,
  owner: string,
  threadId: string,
  input: Input,
  deadline: number,
  reserveBy = Math.min(deadline, Date.now() + 500),
) =>
  transaction<Outcome | Reservation>(db, async (client) => {
    await limitWait(client, reserveBy)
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
    await limitWait(client, reserveBy)
    await client.query("SELECT pg_advisory_xact_lock(73003)")
    // Read at most the latest 24 reservations per owned thread through
    // ordered_turns. Include uploads, failures and pending work, never replays.
    const capacity = await client.query(
      `SELECT count(*) >= 8 OR count(*) FILTER (WHERE owner_id=$1) >= 2 AS full,
       count(attachment_digest) >= 2 AS readers_full,
       $2::boolean AND EXISTS (
         SELECT 1 FROM threads h
         CROSS JOIN LATERAL (
           SELECT created_at FROM turns WHERE thread_id=h.id ORDER BY seq DESC LIMIT 24
         ) recent
         WHERE h.owner_id=$1 AND recent.created_at > now()-interval '1 minute'
         OFFSET 23
       ) AS throttled
       FROM turns JOIN threads ON threads.id=turns.thread_id
       WHERE status='pending' AND deadline>clock_timestamp()`,
      [owner, process.env.NODE_ENV === "production" || process.env.VERCEL === "1"],
    )
    if (capacity.rows[0].throttled)
      return { status: 429, data: { error: "Too many recent requests. Try again in a minute." } }
    if (input.attachment && capacity.rows[0].readers_full)
      return { status: 429, data: { error: "Résumé readers busy. Try again shortly." } }
    if (capacity.rows[0].full)
      return { status: 429, data: { error: "Chat busy. Try again shortly." } }
    await limitWait(client, reserveBy)
    const inserted = await client.query(
      `INSERT INTO turns(thread_id,request_id,text,base_version,deadline,attachment_digest)
      VALUES($1,$2,$3,$4,clock_timestamp()+$5 * interval '1 millisecond',$6)
      ON CONFLICT (thread_id) WHERE status='pending' DO NOTHING RETURNING id,deadline`,
      [
        threadId,
        input.requestId,
        input.text,
        thread.version,
        deadline - Date.now(),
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
      learning: LearningScope | null
      preferences: Preferences | null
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
       ) AS query, (
         SELECT COALESCE(decision->'preferences',
           CASE WHEN decision ? 'snapshot' THEN jsonb_build_object(
             'snapshotId',id,'revision',decision#>'{snapshot,revision}',
             'confirmed',decision#>'{jobSearch,query}') END)
         FROM active WHERE decision ? 'preferences' OR decision ? 'jobSearch'
         ORDER BY seq DESC LIMIT 1
       ) AS preferences, (
         SELECT decision->'learning' FROM active ORDER BY seq DESC LIMIT 1
       ) AS learning`,
      [threadId],
    )
    if (Date.now() >= reserveBy) throw Error("Reservation timed out")
    const { recent, selection, preferences } = context.rows[0]
    return {
      ...input,
      profile: context.rows[0].profile ?? undefined,
      nextRevision: (context.rows[0].profile?.revision ?? 0) + 1,
      recent: recent.reverse(),
      learning: context.rows[0].learning ?? undefined,
      selectionId: selection?.id,
      cards: selection?.cards ?? [],
      awaitingRole: context.rows[0].awaiting ?? false,
      preferences: preferences ?? undefined,
      lastSearch: preferences?.confirmed ?? context.rows[0].query,
      id: inserted.rows[0].id,
      deadline,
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
  const turn = await reserve(db, owner, threadId, input, Date.now() + leaseMs)
  if ("status" in turn) return turn
  const trace: ToolEvent[] = []
  if (Date.now() >= turn.deadline) return stale
  const pending = coordinate({
    trace,
    admitSearch: process.env.VERCEL === "1" ? searchAdmission(db, turn.id) : undefined,
    ...turn,
    lessons: (skills) => lessonLookup(db, skills),
    loadSource: async () => {
      if (!turn.preferences) return
      const saved = await db.query(
        "SELECT decision FROM turns WHERE id=$1 AND thread_id=$2 AND status='completed' AND decision ? 'snapshot'",
        [turn.preferences.snapshotId, threadId],
      )
      return saved.rows[0]?.decision
    },
    explainSavedCard: async (card) => {
      const saved = await db.query(
        `SELECT shown.decision->'jobs' AS jobs, original.decision AS original
         FROM turns shown JOIN turns original ON original.thread_id=shown.thread_id
         WHERE shown.id=$1 AND shown.thread_id=$2 AND original.id=$3
           AND shown.status='completed' AND original.status='completed'`,
        [turn.selectionId, threadId, turn.preferences?.snapshotId],
      )
      const source = saved.rows[0]
      if (
        !source?.original?.snapshot ||
        !turn.profile ||
        !turn.preferences ||
        !turn.cards.includes(card)
      )
        return clarifyChange("Which current role would you like me to explain?")
      const snapshot = source.original.snapshot
      const { excluded } = rankJobs(
        savedPool(source.original),
        turn.profile,
        turn.preferences.proposed ?? turn.preferences.confirmed,
      )
      const explanation = explainSaved(
        {
          ...source.original,
          jobs: source.jobs,
          snapshot: { ...snapshot, excluded },
        },
        card,
        turn.profile?.revision,
        turn.text,
      )
      return {
        ...explanation,
        retrievedAt: snapshot.retrievedAt,
        preferences: { ...turn.preferences, selectedId: card },
      }
    },
    knowledge: knowledgeFor(db),
    record: recordAttempt(db, turn.id),
  }).catch((error: unknown) => {
    // A failed upload must not advance the profile or enqueue sentiment.
    // Persist only an allowlisted recovery code, never the provider error.
    if (
      input.attachment &&
      error instanceof Error &&
      ["Model budget exhausted", "Model capacity", "Provider cooldown"].includes(error.message)
    )
      return { reply: null, intent: "profile", uploadIssue: "capacity" }
    return null
  })
  // Keep late usage settlement, but never commit or wait for a stalled tool.
  const expired = Symbol("expired")
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<typeof expired>((resolve) => {
    timer = setTimeout(() => resolve(expired), Math.max(0, turn.deadline - Date.now()))
  })
  const outcome = await Promise.race([pending, timeout]).finally(() => clearTimeout(timer))
  if (outcome === expired || Date.now() >= turn.deadline) return stale
  const { reply, ...decision } =
    typeof outcome === "string" || !outcome
      ? { reply: outcome, ...(input.attachment && { intent: "profile" }) }
      : outcome
  return transaction(db, async (client) => {
    await limitWait(client, turn.deadline)
    const current = await lock(client, owner, threadId)
    if (!current) return unavailable
    const result = await client.query(
      `UPDATE turns SET reply=$1,decision=$5,finished_at=clock_timestamp(),tool_trace=$6,model_source=$7,
      status=CASE WHEN $1::text IS NULL THEN 'failed' ELSE 'completed' END
      WHERE id=$2 AND thread_id=$3 AND base_version=$4 AND status='pending'
      AND deadline>clock_timestamp() RETURNING ${receipt} AS turn`,
      [reply, turn.id, threadId, current.version, decision, JSON.stringify(trace),
        "source" in coordinate && coordinate.source==="measured" ? "measured" : "simulated"],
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
