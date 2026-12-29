import { afterAll, beforeAll, expect, test } from "bun:test"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { createThreadsApi } from "@/server/threads/api"
import { officialSource } from "@db/knowledge/schema"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a test database")
const schema = "kb_chat_" + crypto.randomUUID().replaceAll("-", "")
const db = new Pool({ connectionString, options: "-c search_path=" + schema })
beforeAll(async () => {
  await db.query("CREATE SCHEMA " + schema)
  await migrate(db)
})
afterAll(async () => {
  await db.query("DROP SCHEMA " + schema + " CASCADE")
  await db.end()
})

test("repeatable migration seeds the official reviewed revision", async () => {
  await migrate(db)
  expect(
    (await db.query("SELECT source,id FROM kb_revisions WHERE active")).rows,
  ).toEqual([
    {
      source: officialSource,
      id: "50a1c1b8602f7b286cad32a2848a80ebf04a11be26252dbe6e8bc171a5383268",
    },
  ])
})

test("answer contains only pinned supporting words, and no unsupported lesson", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)([])
  const answer = await ask("Where do you teach LangGraph?")
  expect(answer.knowledgeStatus).toBe("found")
  expect(answer.citations).toMatchObject([
    {
      source: officialSource,
      reviewed: "2026-12-29",
      week: 2,
      heading: expect.stringContaining("3.1"),
    },
  ])
  expect(answer.reply).toEqual(answer.citations[0].excerpt)
  expect(answer.reply).toContain("LangGraph")
  expect(await ask("Which week covers pytest?")).toMatchObject({
    knowledgeStatus: "missing",
    citations: [],
    reply: "I couldn’t find that in the Alumnx Knowledge Base.",
  })
})

test("outages are distinct from absent facts, including on warm cache hits", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const pin = createKnowledge(db)
  const ask = await pin([])
  expect((await ask("Who founded Alumnx?")).knowledgeStatus).toBe("found")
  await db.query("ALTER TABLE kb_sections RENAME TO paused_sections")
  try {
    expect(await ask("Who founded Alumnx?")).toMatchObject({
      knowledgeStatus: "unavailable",
      citations: [],
    })
  } finally {
    await db.query("ALTER TABLE paused_sections RENAME TO kb_sections")
  }
})

const api = createThreadsApi(db)
const start = async () => {
  let cookie = ""
  const call = (path: string, method = "GET", body?: unknown) =>
    api(
      new Request("http://localhost/api/threads" + path, {
        method,
        headers: { cookie },
        body: JSON.stringify(body),
      }),
    )
  cookie = (await call("")).headers.get("set-cookie")!.split(";")[0]
  const path = "/" + (await (await call("", "POST")).json()).id
  return {
    ask: async (text: string, requestId = crypto.randomUUID()) =>
      (await call(path + "/turns", "POST", { text, requestId })).json(),
    history: async () => (await call(path)).json(),
  }
}

test("program tool commits inspectable evidence and replays it unchanged", async () => {
  const chat = await start()
  const id = crypto.randomUUID()
  const first = await chat.ask("Who founded Alumnx?", id)
  expect(first).toMatchObject({
    intent: "program",
    knowledgeStatus: "found",
    citations: [{ source: officialSource }],
    attempts: [],
  })
  expect(first.reply).toContain("Vijender Pochampally")
  expect(await chat.ask("Who founded Alumnx?", id)).toEqual(first)
  expect((await chat.history()).turns).toEqual([first])
})

test("a successful import changes new turns only, and a failed one preserves the active answer", async () => {
  const { importKnowledge } = await import("@/server/knowledge/import")
  const md = await Bun.file("content/knowledge/alumnx.md").text()
  const first = await start()
  const second = await start()
  const id = crypto.randomUUID()
  const question = "Where do you teach LangGraph?"
  const pinned = await first.ask(question, id)
  expect(pinned.citations[0].reviewed).toBe("2026-12-29")
  const other = await second.ask(question)
  expect(other.citations).toEqual(pinned.citations)
  expect(other.id).not.toEqual(pinned.id)
  const updated = await importKnowledge(
    db,
    md.replace("Building AI Agents", "Updated agent theme"),
    "2026-12-31",
  )
  expect(await first.ask(question, id)).toEqual(pinned)
  expect((await first.history()).turns).toEqual([pinned])
  const next = await first.ask(question)
  expect(next.reply).toContain("Updated agent theme")
  expect(next.citations[0]).toMatchObject({
    reviewed: "2026-12-31",
    revision: updated,
  })
  await expect(
    importKnowledge(db, "No curriculum", "2027-01-01"),
  ).rejects.toThrow()
  expect((await second.ask(question)).citations).toEqual(next.citations)
  expect((await first.history()).turns).toEqual([pinned, next])
})

test("respect requested dates and multiple plans, and answer placement guarantees only from the KB", async () => {
  const { ask } = await start()
  expect(await ask("Does Alumnx guarantee a job?")).toMatchObject({
    intent: "program",
    reply: expect.stringContaining("We do not guarantee a job."),
  })
  expect(
    await ask("How many leaders can attend the 2030 mentorship cohort?"),
  ).toMatchObject({ knowledgeStatus: "missing", citations: [] })
  const plans = await ask(
    "What is the Alumnx fee for Standard and Placement Support?",
  )
  expect(plans.reply).toContain("₹20,060")
  expect(plans.reply).toContain("₹25,000")
  expect(plans.citations).toHaveLength(2)
})

test("clarified fee plans resolve only within their own conversation", async () => {
  const one = await start()
  const two = await start()
  expect(await one.ask("What are the Alumnx fees?")).toMatchObject({
    knowledgeStatus: "clarify",
    citations: [],
  })
  expect((await one.ask("Standard")).reply).toContain("₹20,060")
  expect((await two.ask("Standard")).reply).not.toContain("₹20,060")
  expect((await one.ask("How much does it cost?")).reply).toContain("₹20,060")
})

test("a quoted graduate's own words are attributed to the right person", async () => {
  const chat = await start()
  const turn = await chat.ask("What did Deepanshu Sonwane say?")
  expect(turn).toMatchObject({
    knowledgeStatus: "found",
    citations: [{ heading: expect.stringContaining("5.6") }],
  })
  expect(turn.reply).toContain("Deepanshu Sonwane")
  expect(turn.reply).not.toContain("Sravan Kumar")
})

test("a missing fact identifies the examined revision without attaching unrelated citations", async () => {
  const chat = await start()
  const result = await chat.ask("Which week covers pytest?")
  const active = (
    await db.query("SELECT id,reviewed::text FROM kb_revisions WHERE active")
  ).rows[0]
  expect(result).toMatchObject({
    knowledgeStatus: "missing",
    examined: {
      revision: active.id,
      reviewed: active.reviewed,
      source: officialSource,
    },
    citations: [],
  })
})

test("conflicting fees request clarification without quoting either amount", async () => {
  const chat = await start()
  await db.query(`INSERT INTO kb_sections(revision,id,heading,program,body)
    SELECT revision,'other-price',heading,program,replace(body,'20,060','99,000')
    FROM kb_sections JOIN kb_revisions ON kb_revisions.id=revision
    WHERE active AND kb_sections.id='L106'`)
  try {
    const answer = await chat.ask(
      "What is the Standard AI FDE Accelerator fee?",
    )
    expect(answer).toMatchObject({
      knowledgeStatus: "conflict",
      citations: [],
      clarification: expect.stringContaining("?"),
    })
    expect(answer.reply).not.toContain("₹")
  } finally {
    await db.query("DELETE FROM kb_sections WHERE id='other-price'")
  }
})
