// Exercise overlapping resource limits in a single process. No real providers.
import assert from "node:assert/strict"
import { Pool } from "pg"
import {
  createGateway,
  developmentPrice,
  type Attempt,
  type Stage,
} from "@/server/model"
import { createJobsClient } from "@/server/jobs/mcp"
import { dualSearch } from "@/server/jobs/dual"
import { parseResume } from "@/server/profile/parser"

const connectionString = process.env.TEST_DATABASE_URL
assert(connectionString && new URL(connectionString).pathname.endsWith("_test"))
const db = new Pool({ connectionString, max: 8, connectionTimeoutMillis: 500 })
const latch = Promise.withResolvers<void>()
const receipts = new Map<string, Attempt>()
let active = 0,
  background = 0,
  portal = 0
const model = createGateway({
  model: "fictional",
  source: "simulated",
  price: developmentPrice,
  generate: async ({ stage }) => {
    active++
    if (stage === "sentiment") background++
    try {
      await latch.promise
      return { value: "neutral", usage: { inputTokens: 80, outputTokens: 3 } }
    } finally {
      active--
      if (stage === "sentiment") background--
    }
  },
})
const call = (stage: Stage) =>
  model({
    turnId: crypto.randomUUID(),
    deadline: Date.now() + 12_000,
    record: async (entry) => {
      receipts.set(entry.id, entry)
    },
  })(stage, "fictional")

const listing = {
  title: "Python Engineer",
  url: "https://alumnx.com/jobs/fictional-req",
  skills: ["Python"],
}
const fake = "https://fixture.invalid"
const client = createJobsClient(fake, async (_, init) => {
  const { id, method } = JSON.parse(String(init.body))
  if (!id) return new Response(null, { status: 204 })
  if (method === "initialize") {
    portal++
    try {
      await latch.promise
    } finally {
      portal--
    }
    return Response.json({
      jsonrpc: "2.0",
      id,
      result: { protocolVersion: "2025-11-25" },
    })
  }
  return Response.json({ jsonrpc: "2.0", id, result: { jobs: [listing] } })
})
const search = () =>
  client("search_jobs_by_keyword", { keyword: "Python" }, Date.now() + 5000)
const file = new File(
  [await Bun.file("tests/fixtures/resume/candidate.pdf").arrayBuffer()],
  "candidate.pdf",
)

const clients = await Promise.all(Array.from({ length: 8 }, () => db.connect()))
try {
  const first = call("sentiment")
  await assert.rejects(call("sentiment"), /Model capacity/)
  const other = Array.from({ length: 5 }, () => call("intake"))
  const requests = Array.from({ length: 4 }, search)
  try {
    await assert.rejects(call("intake"), /Model capacity/)
    await assert.rejects(search(), { code: "busy" })
    const files = [parseResume(file), parseResume(file)]
    await assert.rejects(parseResume(file), { status: 429 })
    assert.deepEqual(
      [db.totalCount, db.idleCount, active, background, portal],
      [8, 0, 6, 1, 4],
    )
    assert.equal(receipts.size, 6)
    console.log({
      sql: db.totalCount,
      parsers: files.length,
      model: active,
      background,
      portal,
    })
    const at = performance.now()
    const [texts] = await Promise.all([
      Promise.all(files),
      assert.rejects(db.query("SELECT 1"), /timeout|expired/i),
    ])
    assert(texts.every((t) => t.includes("Skills: Python")))
    console.log({ overflowSqlAndParsingMs: Math.ceil(performance.now() - at) })
  } finally {
    latch.resolve()
  }
  await Promise.all([first, ...other, ...requests])
  assert.deepEqual([active, background, portal], [0, 0, 0])
  assert(
    [...receipts.values()].every(
      (a) => a.result === "success" && a.cost === 0.000092,
    ),
  )
} finally {
  for (const c of clients) c.release()
  await db.end()
}

let attempts = 0
const throttle = createJobsClient(fake, async () => {
  attempts++
  return new Response(null, { status: 429, headers: { "Retry-After": "1" } })
})
await assert.rejects(
  throttle("search_jobs_by_keyword", { keyword: "Python" }, Date.now() + 5000),
  { code: "busy" },
)
await assert.rejects(search(), { code: "busy" })
assert.equal(attempts, 1)
const at = performance.now()
await Bun.sleep(1050)
await search()
console.log({
  throttleWaitMs: Math.ceil(performance.now() - at),
  recovered: true,
})

let aborted = false
const partial = createJobsClient(fake, async (_, init) => {
  const { id, method, params } = JSON.parse(String(init.body))
  if (!id) return new Response(null, { status: 204 })
  if (params.name === "search_jobs_by_resume") {
    await new Promise<void>((resolve) =>
      init.signal!.addEventListener(
        "abort",
        () => {
          aborted = true
          resolve()
        },
        { once: true },
      ),
    )
    throw Error("Simulated search timed out")
  }
  const result =
    method === "initialize"
      ? { protocolVersion: "2025-11-25" }
      : { jobs: [listing] }
  return Response.json({ jsonrpc: "2.0", id, result })
})
const start = performance.now()
const result = await dualSearch(partial, "Python", "Skills: Python")
const elapsedMs = Math.ceil(performance.now() - start)
await Bun.sleep(50)
assert(aborted)
assert(elapsedMs >= 4900 && elapsedMs < 5500)
assert.equal(result.jobs[0].url, listing.url)
assert.match(result.coverage, /résumé search unavailable/)
console.log({ elapsedMs, aborted, partial: result.coverage })
