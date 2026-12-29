// Opt-in real timers. Disposable PostgreSQL schema, no external services.
import assert from "node:assert/strict"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { developmentAdapter } from "@/server/agent"
import { createGateway } from "@/server/model"
import { startSentiment, withSimulatedSentiment } from "@/server/sentiment"
import { createThreadsApi } from "@/server/threads/api"

const connectionString = process.env.TEST_DATABASE_URL
assert(connectionString && new URL(connectionString).pathname.endsWith("_test"))
const mode = process.argv[2]
const schema = mode
  ? process.argv[3]
  : "recovery_" + crypto.randomUUID().replaceAll("-", "")
assert(/^recovery_[0-9a-f]{32}$/.test(schema))
const db = new Pool({
  connectionString,
  max: 8,
  connectionTimeoutMillis: 500,
  options: "-c search_path=" + schema,
})
const sample = async () =>
  (
    await db.query(`
  SELECT count(*) FILTER(WHERE status='evaluated')::int AS done,
    count(*) FILTER(WHERE status='pending')::int AS pending,
    count(*) FILTER(WHERE status='unknown')::int AS unknown,
    count(*) FILTER(WHERE status='running')::int AS running,
    extract(epoch FROM now()-min(created_at) FILTER(WHERE status='pending'))::float8 AS oldest,
    (SELECT count(*)::int FROM model_attempts) AS attempts,
    (SELECT sum((detail->>'cost')::numeric) FROM model_attempts) AS known_usd
  FROM sentiment`)
  ).rows[0]

const worker = async () => {
  assert(mode === "crash" || mode === "recover")
  const adapter = withSimulatedSentiment(developmentAdapter)
  const stop = startSentiment(
    db,
    createGateway({
      ...adapter,
      generate: async (request) => {
        assert.equal(request.stage, "sentiment")
        // The durable dispatch receipt already exists. Simulate a lost provider response.
        if (mode === "crash") process.exit(41)
        return adapter.generate(request)
      },
    }),
  )
  try {
    const deadline = Date.now() + 32_000
    while (Date.now() < deadline) {
      const { pending, running } = await sample()
      if (!pending && !running) return
      await Bun.sleep(100)
    }
    throw Error("Queue did not recover within two poll intervals")
  } finally {
    stop()
  }
}

const base = "http://localhost/api/threads"
const handler = createThreadsApi(db)
const guest = async () => {
  const cookie = (await handler(new Request(base))).headers
    .get("set-cookie")!
    .split(";")[0]
  const reply = await handler(
    new Request(base + "/current", { method: "POST", headers: { cookie } }),
  )
  assert.equal(reply.status, 201)
  return { cookie, url: base + "/" + (await reply.json()).id }
}
const ask = async (
  owner: Awaited<ReturnType<typeof guest>>,
  api = handler,
  file = false,
) =>
  api(
    new Request(owner.url + "/turns", {
      method: "POST",
      ...(file
        ? {
            headers: {
              cookie: owner.cookie,
              "content-type": "application/octet-stream",
              "x-request-id": crypto.randomUUID(),
              "x-resume-type": "pdf",
              "x-resume-consent": "true",
            },
            body: await Bun.file(
              "tests/fixtures/resume/candidate.pdf",
            ).arrayBuffer(),
          }
        : {
            headers: {
              cookie: owner.cookie,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              text: "Who founded Alumnx?",
              requestId: crypto.randomUUID(),
            }),
          }),
    }),
  )

const checkDeadline = async (file: boolean) => {
  const owner = await guest()
  const budget = file ? 25_000 : 12_000
  const gate = Promise.withResolvers<string>()
  let calls = 0
  const stalled = createThreadsApi(db, async (turn) => {
    calls++
    assert.equal(!!turn.attachment, file)
    return gate.promise
  })
  try {
    const at = performance.now()
    const result = await ask(owner, stalled, file)
    const ms = Math.round(performance.now() - at)
    console.log({ file, budget, ms, status: result.status, calls })
    assert.equal(result.status, 409)
    assert.equal(calls, 1)
    assert(ms >= budget - 50 && ms < budget + 500)
  } finally {
    gate.resolve("Too late")
  }
  await Bun.sleep(100)
  const history = await (
    await handler(new Request(owner.url, { headers: { cookie: owner.cookie } }))
  ).json()
  assert.equal(history.version, 0)
  assert.equal(history.turns[0].status, "expired")
  assert.equal(history.turns[0].reply, null)
}

const restart = async () => {
  const owner = await guest()
  for (let i = 0; i < 6; i++) {
    const turn = await (await ask(owner)).json()
    assert.equal(turn.knowledgeStatus, "found")
    assert.equal(turn.attempts.length, 0)
  }
  const run = (label: string) =>
    Bun.spawn(["rtk", "proxy", "bun", import.meta.path, label, schema], {
      stdout: "inherit",
      stderr: "inherit",
    }).exited
  // Respect the real 30s voting window before the first worker starts.
  await Bun.sleep(30_100)
  assert.equal(await run("crash"), 41)
  const before = await sample()
  console.log({ crash: before })
  assert.equal(before.running, 1)
  assert.equal(before.pending, 5)
  assert.equal(before.attempts, 1)
  const at = performance.now()
  assert.equal(await run("recover"), 0)
  const elapsedMs = Math.ceil(performance.now() - at)
  const after = await sample()
  console.log({
    restart: after,
    elapsedMs,
    perMinute: (60_000 * after.done) / elapsedMs,
  })
  assert(elapsedMs < 32_000)
  assert.equal(after.done, 5)
  assert.equal(after.unknown, 1)
  assert.equal(after.pending + after.running, 0)
  assert.equal(after.attempts, 6)
  assert.equal(Number(after.known_usd), 0.00046)
  assert.equal(
    (
      await db.query(
        "SELECT count(DISTINCT turn_id)::int AS n FROM model_attempts",
      )
    ).rows[0].n,
    6,
  )
}
try {
  if (mode) await worker()
  else {
    await db.query("CREATE SCHEMA " + schema)
    try {
      await migrate(db)
      const results = await Promise.allSettled([
        restart(),
        checkDeadline(false),
        checkDeadline(true),
      ])
      for (const item of results)
        if (item.status === "rejected") throw item.reason
    } finally {
      await db.query("DROP SCHEMA " + schema + " CASCADE")
    }
  }
} finally {
  await db.end()
}
