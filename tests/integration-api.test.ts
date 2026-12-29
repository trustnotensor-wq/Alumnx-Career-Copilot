import { afterAll, beforeAll, expect, test } from "bun:test"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { createIntegration } from "@/server/integration/api"
import { createCoordinator } from "@/server/threads/turns"
import { developmentAdapter } from "@/server/agent"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Test DB required")
const schema = "partner_" + crypto.randomUUID().replaceAll("-", "")
const db = new Pool({ connectionString, options: "-c search_path=" + schema })
beforeAll(async () => {
  await db.query("CREATE SCHEMA " + schema)
  await migrate(db)
})
afterAll(async () => {
  await db.query("DROP SCHEMA " + schema + " CASCADE")
  await db.end()
})
const key = crypto.randomUUID()
const api = createIntegration(db, createCoordinator(developmentAdapter), key)
const customer = crypto.randomUUID()
const request = (
  path: string,
  body?: BodyInit,
  headers: Record<string, string> = {},
) =>
  new Request("http://localhost/api/v1/" + path, {
    method:
      path === "feedback" ? "PUT" : path === "conversation" ? "DELETE" : "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + key,
      "x-customer-id": customer,
      "x-request-id": crypto.randomUUID(),
      ...headers,
    },
    body,
  })
const message = (text: string, headers: Record<string, string> = {}) =>
  request("messages", JSON.stringify({ text }), headers)
test("auth, customer and byte limits apply before creating an identity", async () => {
  for (const authorization of ["", "Basic " + key, "Bearer " + key + "x"]) {
    expect((await api(message("hello", { authorization }))).status).toBe(401)
  }
  expect(
    (await createIntegration(db, async () => "bad", "")(message("hello")))
      .status,
  ).toBe(401)
  expect(
    (await api(message("hello", { "x-customer-id": "+123456789" }))).status,
  ).toBe(400)
  expect((await api(message("a".repeat(33000)))).status).toBe(413)
  expect(
    (await api(message("hello", { "x-request-id": "not-valid" }))).status,
  ).toBe(400)
  expect((await db.query("SELECT id FROM guest_sessions")).rows).toHaveLength(0)
})
test("one customer, one conversation, stable replay, private editable feedback and guarded erasure", async () => {
  const headers = { "x-request-id": crypto.randomUUID() }
  const ask = () => api(message("Where do you teach LangGraph?", headers))
  const response = await ask()
  expect(response.headers.has("set-cookie")).toBeFalse()
  expect(response.headers.get("cache-control")).toContain("no-store")
  const a = await response.json()
  expect(a.reply).toContain("Week 2")
  expect(await (await ask()).json()).toEqual(a)
  expect((await api(message("changed", headers))).status).toBe(409)
  const next = await (await api(message("And MCP?"))).json()
  expect(next.conversationId).toBe(a.conversationId)
  expect(next.reply).toContain("Week 6")
  expect(next.citations[0].revision).toBeTruthy()
  expect(next.attempts).toBeUndefined()
  const stranger = { "x-customer-id": crypto.randomUUID() }
  const erase = (extra = {}) =>
    api(
      request("conversation", undefined, {
        "x-conversation-id": a.conversationId,
        ...extra,
      }),
    )
  const vote = (rating: string, extra = {}) =>
    api(
      request("feedback", JSON.stringify({ turnId: a.turnId, rating }), extra),
    )
  expect((await erase(stranger)).status).toBe(204)
  expect((await vote("happy", stranger)).status).toBe(404)
  for (const rating of ["happy", "unhappy", "unhappy"])
    expect((await vote(rating)).status).toBe(200)
  expect(
    (await db.query("SELECT rating FROM feedback WHERE turn_id=$1", [a.turnId]))
      .rows,
  ).toEqual([{ rating: "unhappy" }])
  expect((await erase()).status).toBe(204)
  expect((await vote("neutral")).status).toBe(404)
  const fresh = await (await ask()).json()
  expect(fresh.conversationId).not.toBe(a.conversationId)
  await erase()
  expect((await ask()).status).toBe(200)
  expect((await (await ask()).json()).turnId).toBe(fresh.turnId)
})
test("pending redelivery cannot double dispatch and key rotation preserves identity", async () => {
  const hold = Promise.withResolvers<void>()
  const entered = Promise.withResolvers<void>()
  let calls = 0
  const handle = createIntegration(
    db,
    async () => {
      calls++
      entered.resolve()
      await hold.promise
      return "reply"
    },
    key,
  )
  const h = {
    "x-customer-id": crypto.randomUUID(),
    "x-request-id": crypto.randomUUID(),
  }
  const first = handle(message("hello", h))
  await entered.promise
  try {
    const duplicate = await handle(message("hello", h))
    expect(duplicate.status).toBe(202)
    expect(duplicate.headers.get("retry-after")).toBe("1")
    expect(
      (await handle(message("next", { "x-customer-id": h["x-customer-id"] })))
        .status,
    ).toBe(429)
  } finally {
    hold.resolve()
  }
  const a = await (await first).json()
  const rotated = crypto.randomUUID()
  const other = createIntegration(db, async () => "wrong", rotated)
  expect(
    await (
      await other(
        message("hello", { ...h, authorization: "Bearer " + rotated }),
      )
    ).json(),
  ).toEqual(a)
  expect(calls).toBe(1)
})
test("attachment consent, replay and profile redaction", async () => {
  const h = {
    "x-customer-id": crypto.randomUUID(),
    "x-request-id": crypto.randomUUID(),
    "content-type": "application/pdf",
    "x-resume-type": "pdf",
  }
  const send = (consent: string) =>
    api(
      request("attachments", Bun.file("tests/fixtures/resume/candidate.pdf"), {
        ...h,
        "x-resume-consent": consent,
      }),
    )
  expect((await send("false")).status).toBe(403)
  const a = await (await send("true")).json()
  expect(a.resumeAccepted).toBeTrue()
  expect(a.profile).toBeUndefined()
  expect(a.attempts).toBeUndefined()
  expect(await (await send("true")).json()).toEqual(a)
  expect((await api(message("wrong payload", h))).status).toBe(415)
  expect(
    (
      await api(
        message("wrong payload", { ...h, "content-type": "application/json" }),
      )
    ).status,
  ).toBe(409)
})
