// bun tests/eval/capacity.ts [--hour | --quota-probe | --bursts]
// Disposable PostgreSQL schema, in-process HTTP handlers, real document workers.
// Never connect to the Jobs portal or to a model provider from this benchmark.
import assert from "node:assert/strict"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { developmentAdapter } from "@/server/agent"
import { createJobsClient } from "@/server/jobs/mcp"
import { createGateway } from "@/server/model"
import {
  drainSentiment,
  startSentiment,
  withSimulatedSentiment,
} from "@/server/sentiment"
import { createThreadsApi } from "@/server/threads/api"
import { createCoordinator, type Coordinator } from "@/server/threads/turns"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a dedicated TEST_DATABASE_URL ending in _test")
const schema = "capacity_" + crypto.randomUUID().replaceAll("-", "")
const db = new Pool({
  connectionString,
  options: "-c search_path=" + schema,
  max: 8,
  connectionTimeoutMillis: 500,
})
const hour = process.argv.includes("--hour")
const adapter = withSimulatedSentiment(developmentAdapter)
const gateway = createGateway(adapter, hour ? {} : { requestsPerMinute: 1000 })
const client = createJobsClient("https://fixture.invalid", async (_, init) => {
  const { id, method } = JSON.parse(String(init.body))
  if (!id) return new Response(null, { status: 204 })
  const result =
    method === "initialize"
      ? { protocolVersion: "2025-11-25" }
      : {
          jobs: [
            {
              title: "Python Developer",
              url: "https://alumnx.com/jobs/fixture",
              experience: "2-4 years",
              skills: ["Python"],
              location: "Pune",
            },
          ],
        }
  return Response.json({ jsonrpc: "2.0", id, result })
})
const coordinate = createCoordinator(adapter, undefined, client, gateway)
const api = createThreadsApi(db, coordinate)
const base = "http://localhost/api/threads"
const guest = async () => {
  const response = await api(new Request(base))
  const cookie = response.headers.get("set-cookie")!.split(";")[0]
  const opened = await api(
    new Request(base + "/current", { method: "POST", headers: { cookie } }),
  )
  assert.equal(opened.status, 201)
  return { cookie, url: base + "/" + (await opened.json()).id }
}
type Guest = Awaited<ReturnType<typeof guest>>
const founder = "Who founded Alumnx?"
const jobs = "Find Python jobs in Pune"
const fixtures = await Promise.all(
  ["pdf", "doc", "docx"].map(async (type) => ({
    type,
    body: await Bun.file(
      "tests/fixtures/resume/candidate." + type,
    ).arrayBuffer(),
  })),
)
const submit = async (
  { cookie, url }: Guest,
  payload: string | (typeof fixtures)[number],
  handler = api,
) => {
  const requestId = crypto.randomUUID()
  const start = performance.now()
  const result = await handler(
    new Request(url + "/turns", {
      method: "POST",
      ...(typeof payload === "string"
        ? {
            headers: { cookie, "content-type": "application/json" },
            body: JSON.stringify({ text: payload, requestId }),
          }
        : {
            headers: {
              cookie,
              "content-type": "application/octet-stream",
              "x-request-id": requestId,
              "x-resume-consent": "true",
              "x-resume-type": payload.type,
            },
            body: payload.body,
          }),
    }),
  )
  const turn = await result.json()
  const ms = Math.ceil(performance.now() - start)
  const correct =
    typeof payload !== "string"
      ? turn.profile?.experienceMonths === 36 &&
        turn.profile?.skills?.some(
          (s: { value: string }) => s.value === "Python",
        )
      : payload === jobs
        ? turn.jobs?.[0]?.url === "https://alumnx.com/jobs/fixture" &&
          turn.jobs[0].sources?.length === 2 &&
          turn.snapshot?.revision === 1 &&
          turn.snapshot?.coverage === "Searched by keyword and résumé."
        : turn.knowledgeStatus === "found" &&
          turn.reply.includes("Vijender Pochampally")
  return {
    ms,
    status: result.status,
    retry: result.headers.get("retry-after"),
    valid: result.ok && turn.status === "completed" && !!correct,
    kind: typeof payload === "string" ? "chat" : "file",
  }
}

const probe = async () => {
  for (const requestsPerMinute of [38, 120]) {
    const simulate = createGateway(adapter, { requestsPerMinute })
    const handler = createThreadsApi(
      db,
      createCoordinator(adapter, undefined, client, simulate),
    )
    const owner = await guest()
    let valid = 0
    for (let i = 0; i < 42; i++)
      if ((await submit(owner, fixtures[2], handler)).valid) valid++
    console.log({ requestsPerMinute, valid, invalid: 42 - valid })
    assert.equal(valid, Math.min(requestsPerMinute, 42))
  }
}

// Keep admitted turns pending until all overflow responses have arrived.
// This tests actual admission control rather than racing fast fixture replies.
const burst = async (owners: Guest[]) => {
  const gate = Promise.withResolvers<void>()
  const fallback = setTimeout(gate.resolve, 1500)
  let admitted = 0
  let rejected = 0
  const held: Coordinator = async (turn) => {
    admitted++
    await gate.promise
    return coordinate(turn)
  }
  const handler = createThreadsApi(db, held)
  try {
    const results = await Promise.all(
      owners.map(async (owner) => {
        const result = await submit(owner, founder, handler)
        if (result.status === 429 && ++rejected === owners.length - 8)
          gate.resolve()
        return result
      }),
    )
    const overflow = results.filter((item) => item.status === 429)
    const maxWaitMs = Math.max(...overflow.map((item) => item.ms))
    console.log({ burst: owners.length, admitted, rejected, maxWaitMs })
    assert.equal(admitted, 8)
    assert.equal(rejected, owners.length - 8)
    assert.equal(results.filter((item) => item.valid).length, 8)
    assert(overflow.every((item) => item.retry === "1" && item.ms <= 1000))
  } finally {
    clearTimeout(fallback)
    gate.resolve()
  }
}

type QueueSample = {
  evaluated: number
  pending: number
  running: number
  unknown: number
  oldest_seconds: number | null
  eligible: number
  final_vote_window_ms: number
  fictional_usd: string | null
}

// Include work in flight when measuring backlog. Young, unvoted replies
// inside the 30-second voting window are queued but not yet eligible.
const sentimentSample = async () => {
  const { rows } = await db.query<QueueSample>(`
    SELECT count(*) FILTER(WHERE status='evaluated')::int AS evaluated,
      count(*) FILTER(WHERE status='pending')::int AS pending,
      count(*) FILTER(WHERE status='running')::int AS running,
      count(*) FILTER(WHERE status='unknown')::int AS unknown,
      count(*) FILTER(WHERE status='pending' AND due_at<=now())::int AS eligible,
      extract(epoch FROM now()-min(created_at) FILTER(
        WHERE status IN ('pending','running')))::float8 AS oldest_seconds,
      greatest(0,ceil(1000*extract(epoch FROM
        max(due_at) FILTER(WHERE status='pending')-now())))::int AS final_vote_window_ms,
      (SELECT sum((detail->>'cost')::numeric) FROM model_attempts) AS fictional_usd
    FROM sentiment`)
  const sample = rows[0]
  return { ...sample, backlog: sample.pending + sample.running }
}

const baseline = async (owners: Guest[]) => {
  // Rotate through every owner before returning for their second turn.
  const intervalMs = hour ? 6000 : 50
  const started = performance.now()
  const stop = hour ? startSentiment(db, gateway) : undefined
  console.log({
    owners: owners.length,
    intervalMs,
    providers: "simulated",
    rpm: hour ? "default" : 1000,
    trigger: hour ? "poll" : "accelerated drain",
  })
  try {
    const results = await Promise.all(
      Array.from({ length: 600 }, async (_, i) => {
        await Bun.sleep(
          Math.max(0, started + i * intervalMs - performance.now()),
        )
        const owner = owners[i % 300]
        const paired = i % 5 === 0 || i % 5 === 3
        const payload = !paired ? founder : i < 300 ? fixtures[i % 3] : jobs
        return submit(owner, payload)
      }),
    )
    const p95 = (kind: string) => {
      const durations = results
        .filter((r) => r.kind === kind)
        .map((r) => r.ms)
        .sort((a, b) => a - b)
      return durations[Math.ceil(durations.length * 0.95) - 1]
    }
    const invalid = results.filter((r) => !r.valid)
    const chatP95 = p95("chat")
    const fileP95 = p95("file")
    console.log({
      valid: 600 - invalid.length,
      invalid: invalid.length,
      chatP95,
      fileP95,
      elapsedMs: Math.ceil(performance.now() - started),
      failureExamples: invalid.slice(0, 3),
    })
    // Preserve the first measurement before waiting or changing eligibility.
    const initial = await sentimentSample()
    console.log({
      phase: "last foreground response",
      ...initial,
      evaluatedPerMinute: Number(
        ((initial.evaluated * 60_000) / (performance.now() - started)).toFixed(2),
      ),
    })
    if (hour) {
      // Let the existing production timer run. Do not force a poll or change
      // vote eligibility in the real-time run.
      await Bun.sleep(initial.final_vote_window_ms)
    } else {
      await db.query("UPDATE sentiment SET due_at=now() WHERE status='pending'")
    }
    const before = await sentimentSample()
    const at = performance.now()
    let after = before
    if (hour) {
      console.log({ phase: "voting window closed", ...before })
      for (let poll = 1; poll <= 2 && after.backlog; poll++) {
        await Bun.sleep(15_000)
        after = await sentimentSample()
        console.log({ phase: "poll interval", poll, ...after })
      }
    } else {
      await drainSentiment(db, gateway)
      after = await sentimentSample()
    }
    const elapsed = performance.now() - at
    const drained = after.evaluated - before.evaluated
    console.log({
      phase: "final",
      ...after,
      drained,
      drainWindowMs: Math.ceil(elapsed),
      evaluatedPerMinute: before.backlog
        ? Number(((drained * 60_000) / elapsed).toFixed(2))
        : null,
    })
    assert.equal(results.filter((r) => r.kind === "file").length, 120)
    assert(invalid.length <= 6 && chatP95 <= 8000 && fileP95 <= 20000)
    assert(!before.backlog || drained > 0, "Sentiment evaluation stalled")
    assert.equal(after.unknown, 0)
    assert.equal(after.backlog, 0)
    assert(after.evaluated >= 600 - invalid.length)
  } finally {
    stop?.()
  }
}

const poolRecovery = async (owner: Guest, other: Guest) => {
  let calls = 0
  const handler = createThreadsApi(db, async (turn) => {
    calls++
    return coordinate(turn)
  })
  const clients = await Promise.all(
    Array.from({ length: 8 }, () => db.connect()),
  )
  try {
    const result = await submit(owner, founder, handler)
    console.log({
      pool: db.totalCount,
      unavailable: result.status,
      waitMs: result.ms,
      calls,
    })
    assert.equal(db.totalCount, 8)
    assert.equal(result.status, 503)
    assert.equal(result.retry, "1")
    assert.equal(calls, 0)
    assert(result.ms >= 450 && result.ms <= 1000)
  } finally {
    clients.forEach((client) => client.release())
  }
  const foreign = await submit(
    { ...owner, cookie: other.cookie },
    founder,
    handler,
  )
  assert.equal(foreign.status, 404)
  assert.equal(calls, 0)
  assert((await submit(owner, founder, handler)).valid)
  assert.equal(calls, 1)
  console.log({ foreign: foreign.status, recovered: true })
}

await db.query("CREATE SCHEMA " + schema)
try {
  await migrate(db)
  if (process.argv.includes("--quota-probe")) await probe()
  else {
    const owners: Guest[] = []
    while (owners.length < 300)
      owners.push(...(await Promise.all(Array.from({ length: 30 }, guest))))
    if (!process.argv.includes("--bursts")) await baseline(owners)
    await burst(owners.slice(0, 30))
    await burst(owners.slice(0, 50))
    await poolRecovery(owners[0], owners[1])
  }
} finally {
  await db.query("DROP SCHEMA " + schema + " CASCADE")
  await db.end()
}
