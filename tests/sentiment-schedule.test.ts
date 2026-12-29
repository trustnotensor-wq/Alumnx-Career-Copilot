import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { developmentAdapter } from "@/server/agent"
import { createGateway } from "@/server/model"
import { withSimulatedSentiment } from "@/server/sentiment"
import { createSchedule } from "@/server/sentiment/schedule"
import { createThreadsApi } from "@/server/threads/api"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a dedicated TEST_DATABASE_URL ending in _test")
const schema = "schedule_" + crypto.randomUUID().replaceAll("-", "")
const db = new Pool({
  connectionString,
  max: 1,
  options: "-c search_path=" + schema,
})
const gateway = createGateway(withSimulatedSentiment(developmentAdapter))
const api = createThreadsApi(db)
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

const send = async () => {
  const guest = await api(new Request(endpoint))
  const cookie = guest.headers.get("set-cookie")!.split(";")[0]
  const opened = await api(
    new Request(endpoint + "/current", { method: "POST", headers: { cookie } }),
  )
  const { id } = await opened.json()
  const request = new Request(endpoint + "/" + id + "/turns", {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({
      text: "Who founded Alumnx AI Labs?",
      requestId: crypto.randomUUID(),
    }),
  })
  const response = await api(request)
  expect(response.status).toBe(200)
  return { request, response }
}
const advance = async () => {
  await db.query("UPDATE sentiment SET due_at=now()")
}
const statuses = async () =>
  (await db.query("SELECT status FROM sentiment ORDER BY created_at")).rows.map(
    (r) => r.status,
  )

test("the response completes before the voting window, then an isolated function assesses the pending reply", async () => {
  const { request, response } = await send()
  const callbacks: (() => Promise<void>)[] = []
  const sleep = async (ms: number) => {
    expect(ms).toBeGreaterThan(28_000)
    expect(ms).toBeLessThanOrEqual(35_000)
    await advance()
  }
  const schedule = createSchedule(db, gateway, sleep)
  schedule(request, response, (callback) => callbacks.push(callback))
  expect(callbacks).toHaveLength(1)
  expect((await response.json()).status).toBe("completed")
  expect(await statuses()).toEqual(["pending"])
  await callbacks[0]()
  expect(await statuses()).toEqual(["evaluated"])
})

const bridge = (op: string, method = "POST") =>
  new Request("http://localhost/api/v1/" + op, { method })
test("concurrent browser and bridge responses share a delayed wake, votes win, and old replays do not sleep", async () => {
  const first = await send(),
    second = await send()
  const { id } = await first.response.clone().json()
  const work: (() => Promise<void>)[] = []
  const pauses: number[] = []
  const schedule = createSchedule(db, gateway, async (ms) => {
    pauses.push(ms)
    await db.query(
      "INSERT INTO feedback(turn_id,rating) VALUES ($1,'happy') ON CONFLICT DO NOTHING",
      [id],
    )
    await advance()
  })
  const defer = (callback: () => Promise<void>) => work.push(callback)
  schedule(first.request, first.response, defer)
  schedule(bridge("messages"), second.response, defer)
  schedule(bridge("attachments"), second.response, defer)
  await Promise.all(work.splice(0).map((callback) => callback()))
  expect(pauses).toHaveLength(1)
  expect(await statuses()).toEqual(["voted", "evaluated"])
  schedule(bridge("messages"), second.response, defer)
  await Promise.all(work.map((callback) => callback()))
  expect(pauses).toHaveLength(1)
})

test("a later successful history read recovers due work after a terminated callback without polling", async () => {
  const { request, response } = await send()
  const schedule = createSchedule(db, gateway)
  const work: (() => Promise<void>)[] = []
  const defer = (callback: () => Promise<void>) => work.push(callback)
  for (const status of [202, 400, 401, 403, 429, 503])
    schedule(request, new Response(null, { status }), defer)
  schedule(
    new Request(endpoint + "/current", { method: "POST" }),
    response,
    defer,
  )
  expect(work).toHaveLength(0)
  await advance()
  const history = new Request(request.url.replace(/\/turns$/, ""))
  schedule(history, response, defer)
  schedule(history, response, defer)
  expect(work).toHaveLength(1)
  await work[0]()
  expect(await statuses()).toEqual(["evaluated"])
})

test("one bounded catch-up batch leaves excess work for later traffic", async () => {
  const schedule = createSchedule(db, gateway)
  const work: (() => Promise<void>)[] = []
  for (let i = 0; i < 9; i++) await send()
  await advance()
  const { request, response } = await send()
  schedule(new Request(request.url.replace(/\/turns$/, "")), response, (cb) =>
    work.push(cb),
  )
  await work[0]()
  expect((await statuses()).filter((s) => s === "evaluated")).toHaveLength(8)
  expect((await statuses()).filter((s) => s === "pending")).toHaveLength(2)
})

test("only a local app starts the interval, Vercel uses after and builds or missing databases stay idle", async () => {
  const { workerMode } = await import("@/server/sentiment/schedule")
  const local = { DATABASE_URL: "test-only", NODE_ENV: "production" }
  const hosted = { ...local, VERCEL: "1" }
  expect(workerMode(local)).toBe("interval")
  expect(workerMode(hosted)).toBe("after")
  expect(workerMode({ ...hosted, NODE_ENV: "test" })).toBe("off")
  expect(workerMode({ ...hosted, NEXT_PHASE: "phase-production-build" })).toBe(
    "off",
  )
  expect(workerMode({ VERCEL: "1" })).toBe("off")
})
