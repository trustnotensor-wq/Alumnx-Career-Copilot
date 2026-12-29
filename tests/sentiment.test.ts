import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { developmentAdapter } from "@/server/agent"
import { createGateway } from "@/server/model"
import {
  drainSentiment,
  startSentiment,
  withSimulatedSentiment,
} from "@/server/sentiment"
import { createThreadsApi } from "@/server/threads/api"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a dedicated TEST_DATABASE_URL ending in _test")
const schema = "sentiment_" + crypto.randomUUID().replaceAll("-", "")
// One connection verifies no transaction is held during the model call.
const db = new Pool({
  connectionString,
  max: 1,
  options: "-c search_path=" + schema,
})
const api = createThreadsApi(db)
const adapter = withSimulatedSentiment(developmentAdapter)
const endpoint = "http://localhost/api/threads"

beforeAll(async () => {
  await db.query("CREATE SCHEMA " + schema)
  await migrate(db)
})
beforeEach(async () => {
  await db.query("DELETE FROM guest_sessions")
})
afterAll(async () => {
  await db.query("DROP SCHEMA " + schema + " CASCADE")
  await db.end()
})

const conversation = async () => {
  const guest = await api(new Request(endpoint))
  const cookie = guest.headers.get("set-cookie")!.split(";")[0]
  const post = async (path: string, body: object) => {
    const result = await api(
      new Request(endpoint + path, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    )
    expect(result.ok).toBeTrue()
    return result.json()
  }
  const { id } = await post("/current", {})
  return async (text = "Who founded Alumnx AI Labs?"): Promise<string> =>
    (await post("/" + id + "/turns", { text, requestId: crypto.randomUUID() }))
      .id
}

const assessment = async (id: string) =>
  (await db.query("SELECT * FROM sentiment WHERE turn_id=$1", [id])).rows[0]
const vote = (id: string) =>
  db.query("INSERT INTO feedback(turn_id,rating) VALUES ($1,'unhappy')", [id])
const advance = () => db.query("UPDATE sentiment SET due_at=now()")
const attempts = async () =>
  (
    await db.query(
      "SELECT detail FROM model_attempts WHERE detail->>'stage'='sentiment'",
    )
  ).rows

test("atomic reply queue waits for votes, prioritizes oldest, redacts context and drains without duplicate charges", async () => {
  const send = await conversation()
  const first = await send()
  const second = await send("Thanks, Jane jane@example.com +1 555 012 0000")
  const third = await send("Not helpful")
  const row = await assessment(first)
  expect(row.status).toBe("pending")
  expect(+row.due_at - +row.created_at).toBe(30_000)
  const contexts: string[] = []
  const gateway = createGateway({
    ...adapter,
    generate: async (request) => {
      contexts.push(request.context)
      return adapter.generate(request)
    },
  })
  expect(await drainSentiment(db, gateway)).toBe(0)
  await vote(third)
  await advance()
  expect(await drainSentiment(db, gateway)).toBe(2)
  expect(await drainSentiment(db, gateway)).toBe(0)
  expect(contexts.map((context) => JSON.parse(context).followingTone)).toEqual([
    "positive",
    "negative",
  ])
  expect(contexts.join("")).not.toMatch(/Jane|@|555|found|Vijender/i)
  expect(await assessment(first)).toMatchObject({
    status: "evaluated",
    rating: "happy",
  })
  expect(await assessment(second)).toMatchObject({
    status: "evaluated",
    rating: "unhappy",
  })
  expect(await assessment(third)).toMatchObject({
    status: "voted",
    rating: null,
  })
  expect(await attempts()).toHaveLength(2)
  await vote(first)
  expect(await assessment(first)).toMatchObject({
    status: "voted",
    rating: null,
  })
  expect(await attempts()).toHaveLength(2)
})

test("vote during inference wins, metered cost retained, simultaneous drain sees a running lease", async () => {
  const id = await (await conversation())()
  await advance()
  let concurrent: number | undefined
  const gateway = createGateway({
    ...adapter,
    generate: async (request) => {
      concurrent = await drainSentiment(db, createGateway(adapter))
      await vote(id)
      return adapter.generate(request)
    },
  })
  await drainSentiment(db, gateway)
  expect(concurrent).toBe(0)
  expect(await assessment(id)).toMatchObject({ status: "voted", rating: null })
  expect(await attempts()).toMatchObject([
    {
      detail: {
        source: "simulated",
        cost: 0.000092,
        inputTokens: 80,
        outputTokens: 3,
        turnId: id,
        result: "success",
      },
    },
  ])
})

test("deletion during inference cannot revive a turn", async () => {
  const id = await (await conversation())()
  await advance()
  await drainSentiment(
    db,
    createGateway({
      ...adapter,
      generate: async (request) => {
        await db.query("DELETE FROM threads")
        return adapter.generate(request)
      },
    }),
  )
  expect(await assessment(id)).toBeUndefined()
  expect(await attempts()).toHaveLength(0)
})

test("startup wakes pending work, budget pauses without dispatch or losing the item", async () => {
  const id = await (await conversation())()
  await advance()
  expect(
    await drainSentiment(db, createGateway(adapter, { requestsPerMinute: 0 })),
  ).toBe(0)
  expect((await assessment(id)).status).toBe("pending")
  expect(await attempts()).toHaveLength(0)
  const stop = startSentiment(db, createGateway(adapter))
  try {
    const deadline = Date.now() + 1_000
    while (
      Date.now() < deadline &&
      (await assessment(id)).status !== "evaluated"
    )
      await Bun.sleep(5)
    expect((await assessment(id)).status).toBe("evaluated")
  } finally {
    stop()
  }
})

test("expired pre-dispatch lease recovers, uncertain dispatch or 24h expiry is never retried", async () => {
  const send = await conversation()
  const safe = await send()
  const expired = await send()
  await advance()
  await db.query(
    "UPDATE sentiment SET created_at=now()-interval '24 hours' WHERE turn_id=$1",
    [expired],
  )
  const abandoned = (id: string, dispatched: boolean) =>
    db.query(
      `UPDATE sentiment SET status='running',lease_id=gen_random_uuid(),
      lease_until=now()-interval '1 second',dispatched_at=CASE WHEN $2 THEN now() END
      WHERE turn_id=$1`,
      [id, dispatched],
    )
  await abandoned(safe, false)
  expect(await drainSentiment(db, createGateway(adapter))).toBe(1)
  expect((await assessment(safe)).status).toBe("evaluated")
  expect((await assessment(expired)).status).toBe("unknown")
  const unsafe = await send()
  await abandoned(unsafe, true)
  expect(await drainSentiment(db, createGateway(adapter))).toBe(0)
  expect((await assessment(unsafe)).status).toBe("unknown")
  expect(await attempts()).toHaveLength(1)
})

test("malformed labels and ambiguous provider failures count as unknown with no retries", async () => {
  const send = await conversation()
  const first = await send()
  const second = await send()
  await advance()
  let calls = 0
  const gateway = createGateway({
    ...adapter,
    generate: async () =>
      ++calls === 1 ? { value: "bad label" } : { failure: "ambiguous" },
  })
  expect(await drainSentiment(db, gateway)).toBe(2)
  expect(await drainSentiment(db, gateway)).toBe(0)
  expect((await assessment(first)).status).toBe("unknown")
  expect((await assessment(second)).status).toBe("unknown")
  expect(await attempts()).toHaveLength(2)
  expect(calls).toBe(2)
})

test("reviewer distribution and all five billable sentiment attempts reconcile after a late vote", async () => {
  const { report } = await import("@/server/review/report")
  const send = await conversation()
  const turns: string[] = []
  for (let i = 0; i < 10; i++) turns.push(await send())
  for (const id of turns.slice(0, 4)) await vote(id)
  expect((await report(db)).waiting).toBe(6)
  await db.query(
    "UPDATE sentiment SET created_at=now()-interval '25 hours' WHERE turn_id=$1",
    [turns[9]],
  )
  await advance()
  expect(await drainSentiment(db, createGateway(adapter))).toBe(5)
  const before = await report(db)
  expect(before).toMatchObject({
    completed: 10,
    human: { total: 4 },
    inferred: { total: 5 },
    unknown: 1,
    waiting: 0,
  })
  await vote(turns[4])
  const after = await report(db)
  expect(after).toMatchObject({
    completed: 10,
    human: { total: 5 },
    inferred: { total: 4 },
    unknown: 1,
    waiting: 0,
  })
  expect(after.usage).toEqual(before.usage)
  expect(after.usage).toMatchObject([
    {
      label: "Simulated",
      total: "USD $0.00046",
      tokens: "400 input · 15 output tokens",
      stages: [{ stage: "sentiment", total: "USD $0.00046" }],
    },
  ])
  expect(after.categories[0].usage).toEqual(after.usage)
  expect(after.conversations[0].usage).toEqual(after.usage)
  const charged = after.conversations[0].turns.filter(
    (row) => row.calls.length > 0,
  )
  expect(charged).toHaveLength(5)
  for (const row of charged) expect(row.usage[0].total).toBe("USD $0.000092")
  expect(charged.filter((row) => row.human)).toHaveLength(1)
  expect(await attempts()).toHaveLength(5)
})

test("review traces contain only safe tool metadata and distinguish simulated from measured sentiment", async () => {
  const { report } = await import("@/server/review/report")
  const send = await conversation()
  const id = await send()
  await db.query("UPDATE turns SET tool_trace=$1 WHERE id=$2", [
    JSON.stringify([
      {
        tool: "search_jobs_by_keyword",
        result: "received",
        ms: 12,
        args: "private-name",
      },
    ]),
    id,
  ])
  await advance()
  await drainSentiment(db, createGateway(adapter))
  const summary = await report(db)
  expect(JSON.stringify(summary)).not.toContain("private-name")
  expect(JSON.stringify(summary)).not.toContain(id)
  expect(summary.conversations[0].turns[0].tools).toEqual([
    { tool: "search_jobs_by_keyword", result: "received", ms: 12 },
  ])
  expect(summary.simulated.total).toBe(1)
  expect(summary.measured.total).toBe(0)
  await db.query(
    `UPDATE model_attempts SET detail=jsonb_set(detail,'{source}','"measured"') WHERE turn_id=$1`,
    [id],
  )
  expect((await report(db)).measured.total).toBe(1)
})

test("a provider change never bills the live model for pending demo replies", async () => {
  const send = await conversation()
  const id = await send()
  await advance()
  let invoked = 0
  const gateway = createGateway({
    ...adapter,
    source: "measured",
    generate: async () => {
      invoked++
      return { value: "neutral" }
    },
  })
  expect(await drainSentiment(db, gateway)).toBe(0)
  expect(invoked).toBe(0)
  expect((await assessment(id)).status).toBe("pending")
  expect(await drainSentiment(db, createGateway(adapter))).toBe(1)
})
