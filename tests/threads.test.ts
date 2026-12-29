import { afterAll, beforeAll, expect, test } from "bun:test"
import { Pool } from "pg"
import { createThreadsApi } from "@/server/threads/api"
import { migrate } from "@db/threads/migrate"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a dedicated TEST_DATABASE_URL ending in _test")
const schema = "chat_" + crypto.randomUUID().replaceAll("-", "")
const pool = new Pool({
  connectionString,
  options: "-c search_path=" + schema,
  max: 4,
})
beforeAll(async () => {
  await pool.query("CREATE SCHEMA " + schema)
  await migrate(pool)
})
afterAll(async () => {
  await pool.query("DROP SCHEMA " + schema + " CASCADE")
  await pool.end()
})

const api = createThreadsApi(pool)
const call = (
  cookie = "",
  path = "",
  method = "GET",
  body?: unknown,
  handle = api,
) =>
  handle(
    new Request("http://localhost/api/threads" + path, {
      method,
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  )
const guest = async () => {
  const response = await call()
  expect(response.status).toBe(200)
  const cookie = response.headers.get("set-cookie")!
  expect(cookie).toMatch(/HttpOnly/i)
  expect(cookie).toMatch(/Max-Age=/i)
  return cookie.split(";")[0]
}
const start = async () => {
  const cookie = await guest()
  const response = await call(cookie, "", "POST", {})
  expect(response.status).toBe(201)
  return { cookie, path: "/" + (await response.json()).id }
}

test("valid guest cookie restores only owned conversations across handlers", async () => {
  const { cookie, path } = await start()
  const other = await guest()
  const list = await call(cookie, "", "GET", undefined, createThreadsApi(pool))
  expect((await list.json()).threads).toMatchObject([{ id: path.slice(1) }])
  expect(await (await call(other)).json()).toEqual({ threads: [] })
  expect((await call(other, path)).status).toBe(404)
  expect((await call(other, path, "DELETE")).status).toBe(404)
  expect(await (await call(cookie, path)).json()).toEqual({
    id: path.slice(1),
    version: 0,
    turns: [],
  })
  expect((await call(cookie, path, "DELETE")).status).toBe(204)
  expect((await call(cookie, path)).status).toBe(404)
})

const message = (text = "Which Python roles are in Bengaluru?") => ({
  requestId: crypto.randomUUID(),
  text,
})
test("retries replay one development receipt and ordered history survives reconnect", async () => {
  const { cookie, path } = await start()
  const input = message()
  const send = (data: unknown) => call(cookie, path + "/turns", "POST", data)
  const first = await send(input)
  expect(first.status).toBe(200)
  const receipt = await first.json()
  expect(receipt).toMatchObject({
    ...input,
    status: "completed",
    reply: expect.stringContaining("Development"),
  })
  expect(await (await send(input)).json()).toEqual(receipt)
  expect((await send({ ...input, text: "changed" })).status).toBe(409)
  expect(
    (await call(await guest(), path + "/turns", "POST", input)).status,
  ).toBe(404)
  const second = await (await send(message("What about Hyderabad?"))).json()
  expect(await (await call(cookie, path)).json()).toEqual({
    id: path.slice(1),
    version: 2,
    turns: [receipt, second],
  })
})

const pauseReply = async (leaseMs = 12000) => {
  const { cookie, path } = await start()
  const entered = Promise.withResolvers<void>()
  const gate = Promise.withResolvers<string>()
  let attempts = 0
  const handler = createThreadsApi(
    pool,
    async () => {
      attempts++
      entered.resolve()
      return gate.promise
    },
    leaseMs,
  )
  const input = message()
  const send = (data: unknown) =>
    call(cookie, path + "/turns", "POST", data, handler)
  const pending = send(input)
  await entered.promise
  return {
    cookie,
    path,
    input,
    send,
    pending,
    attempts: () => attempts,
    release: () => gate.resolve("First reply"),
  }
}

test("pending and completed retries never redispatch, conflicting requests stay out", async () => {
  const work = await pauseReply()
  const pending = await (await work.send(work.input)).json()
  expect(pending.status).toBe("pending")
  expect((await work.send({ ...work.input, text: "different" })).status).toBe(
    409,
  )
  const busy = await work.send(message("second"))
  expect(busy.status).toBe(429)
  expect(busy.headers.get("retry-after")).toBe("1")
  work.release()
  const done = await (await work.pending).json()
  expect(done).toMatchObject({
    id: pending.id,
    status: "completed",
    reply: "First reply",
  })
  expect(await (await work.send(work.input)).json()).toEqual(done)
  expect(work.attempts()).toBe(1)
})

test("deletion fences dispatch and removes the conversation", async () => {
  const work = await pauseReply()
  expect((await call(work.cookie, work.path, "DELETE")).status).toBe(204)
  work.release()
  expect((await work.pending).status).toBe(404)
  expect((await work.send(work.input)).status).toBe(404)
  expect((await call(work.cookie, work.path)).status).toBe(404)
})

test.each([true, false])(
  "expired writer cannot commit, replacement %s",
  async (replace) => {
    const work = await pauseReply(10)
    await Bun.sleep(25)
    const { cookie, path } = work
    if (replace)
      expect(
        (await call(cookie, path + "/turns", "POST", message("Next"))).status,
      ).toBe(200)
    work.release()
    expect((await work.pending).status).toBe(409)
    const expired = await (await work.send(work.input)).json()
    expect(expired).toMatchObject({ status: "expired", reply: null })
    const history = await (await call(cookie, path)).json()
    expect(history.version).toBe(replace ? 1 : 0)
    expect(history.turns[0]).toEqual(expired)
    expect(work.attempts()).toBe(1)
  },
)

test("invalid input and foreign origins cannot dispatch", async () => {
  const { cookie, path } = await start()
  for (const data of [
    message(" "),
    message("x".repeat(4001)),
    { ...message(), owner: "fake" },
  ])
    expect((await call(cookie, path + "/turns", "POST", data)).status).toBe(400)
  for (const origin of ["null", "malformed", "https://other.example"])
    expect(
      (
        await api(
          new Request("http://localhost/api/threads" + path, {
            method: "DELETE",
            headers: { cookie, origin },
          }),
        )
      ).status,
    ).toBe(403)
  expect((await call(cookie, path)).status).toBe(200)
})

test("failed coordinator is replayed without advancing state", async () => {
  const { cookie, path } = await start()
  const input = message()
  const failing = createThreadsApi(pool, async () => {
    throw Error("provider unavailable")
  })
  const first = await (
    await call(cookie, path + "/turns", "POST", input, failing)
  ).json()
  expect(first).toMatchObject({ status: "failed", reply: null })
  expect(
    await (await call(cookie, path + "/turns", "POST", input)).json(),
  ).toEqual(first)
  expect((await (await call(cookie, path)).json()).version).toBe(0)
})
