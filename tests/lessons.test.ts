import { afterAll, beforeAll, expect, test } from "bun:test"
import { Pool } from "pg"
import { knowledgeSchema, officialSource } from "@db/knowledge/schema"
import { importKnowledge, seedKnowledge } from "@/server/knowledge/import"
import { lessonLookup } from "@/server/knowledge/lessons"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a dedicated test database")
const schema = "lessons_" + crypto.randomUUID().replaceAll("-", "")
const db = new Pool({ connectionString, options: "-c search_path=" + schema })
let revision: string
beforeAll(async () => {
  await db.query("CREATE SCHEMA " + schema)
  await db.query(knowledgeSchema)
  revision = await seedKnowledge(db)
})
afterAll(async () => {
  await db.query("DROP SCHEMA " + schema + " CASCADE")
  await db.end()
})

test("map selected skills to exact official lessons without borrowing a citation for pytest", async () => {
  const answer = await lessonLookup(db, ["LangGraph", "MCP", "pytest"])
  expect(answer.knowledgeStatus).toBe("found")
  expect(answer.examined).toEqual({
    revision,
    source: officialSource,
    reviewed: "2026-12-29",
  })
  expect(answer.reply).toMatch(/LangGraph.*Week 2.*§3\.1/)
  expect(answer.reply).toMatch(/MCP.*Week 6.*§3\.1/)
  expect(answer.reply).toMatch(/pytest.*no documented lesson/i)
  expect(answer.citations).toMatchObject([
    {
      week: 2,
      revision,
      source: officialSource,
      heading: expect.stringContaining("3.1"),
      excerpt: expect.stringContaining(
        "Agent Frameworks | Build Agents using LangChain, LangGraph",
      ),
    },
    {
      week: 6,
      revision,
      source: officialSource,
      heading: expect.stringContaining("3.1"),
      excerpt: expect.stringContaining("Tool Integration with MCP"),
    },
  ])
  expect(answer.evidence).toEqual(
    answer.citations.map((citation) => citation.id),
  )
})

test("safe aliases, case variants and shared weekly citations are deduplicated", async () => {
  const answer = await lessonLookup(db, [
    "langgraph",
    "LANGGRAPH",
    "LangChain",
    "Model Context Protocol",
    "MCP",
    "retrieval augmented generation",
    "LLMs",
  ])
  expect(answer.citations.map(({ week }) => week)).toEqual([2, 6, 4, 1])
  expect(answer.reply).toMatch(/langgraph.*Week 2/)
  expect(answer.reply).toMatch(/LangChain.*Week 2/)
  expect(answer.reply).toMatch(/Model Context Protocol.*Week 6/)
  expect(answer.reply).toMatch(/retrieval augmented generation.*Week 4/)
  expect(answer.reply.split("\n")).toHaveLength(5)
})

test("neither substrings, header text, unrelated sections nor unsupported qualifiers prove a lesson", async () => {
  const answer = await lessonLookup(db, [
    "Lang",
    "CP",
    "LangGraph Studio",
    "Java",
    "Daily topics",
    "LangSmith",
    "pytest",
  ])
  expect(answer).toMatchObject({
    knowledgeStatus: "missing",
    examined: { revision },
    citations: [],
    evidence: [],
  })
  expect(answer.reply).not.toContain("Week")
})

test("an inactive official source or database outage cannot produce a missing-lesson claim", async () => {
  await db.query("UPDATE kb_revisions SET active=false")
  try {
    expect(await lessonLookup(db, ["LangGraph", "pytest"])).toMatchObject({
      knowledgeStatus: "unavailable",
      citations: [],
      evidence: [],
      reply: expect.stringMatching(/temporarily unavailable/i),
    })
  } finally {
    await db.query("UPDATE kb_revisions SET active=true WHERE id=$1", [
      revision,
    ])
  }
  await db.query("ALTER TABLE kb_sections RENAME TO paused")
  try {
    expect(await lessonLookup(db, ["MCP"])).toMatchObject({
      knowledgeStatus: "unavailable",
      citations: [],
    })
  } finally {
    await db.query("ALTER TABLE paused RENAME TO kb_sections")
  }
})

test("an invalid or oversized topic cannot create a citation or hide a supported lesson", async () => {
  const answer = await lessonLookup(db, [
    "",
    " ",
    "MCP",
    "x".repeat(4096),
    "MCP\nWeek 1",
    "https://example.invalid",
  ])
  expect(answer.citations.map(({ week }) => week)).toEqual([6])
  expect(answer.reply).not.toMatch(/xxx|example|Week 1/)
  expect(await lessonLookup(db, [])).toMatchObject({
    knowledgeStatus: "clarify",
    citations: [],
  })
})

test("a weekly project name, calendar or incidental mention cannot establish a taught topic", async () => {
  expect(
    await lessonLookup(db, ["WhatsApp", "camera", "Jan", "Saturday"]),
  ).toMatchObject({
    knowledgeStatus: "missing",
    citations: [],
    evidence: [],
  })
})

test("a new review replaces lessons for new turns only, including punctuation-sensitive terms", async () => {
  const before = await lessonLookup(db, ["pytest", "C++", "C#"])
  const markdown = await Bun.file("content/knowledge/alumnx.md").text()
  const updated = await importKnowledge(
    db,
    markdown.replace(
      "• Agent Evals",
      "• Agent Evals • Testing with pytest and C++",
    ),
    "2027-01-01",
  )
  try {
    const after = await lessonLookup(db, ["pytest", "C++", "C#", "MCP"])
    expect(after.citations.map((row) => row.revision)).toEqual([
      updated,
      updated,
    ])
    expect(after.reply).toMatch(/pytest.*Week 2/)
    expect(after.reply).toMatch(/C\+\+.*Week 2/)
    expect(after.reply).toMatch(/C#.*no documented lesson/i)
    expect(before).toMatchObject({
      knowledgeStatus: "missing",
      examined: { revision },
      citations: [],
    })
  } finally {
    await db.query("UPDATE kb_revisions SET active=false")
    await db.query("UPDATE kb_revisions SET active=true WHERE id=$1", [
      revision,
    ])
  }
})

test("a malformed week cannot erase another lesson or turn an outage into an absence", async () => {
  const original = await db.query(
    "SELECT id,body FROM kb_sections WHERE revision=$1 AND week=6",
    [revision],
  )
  const { id, body } = original.rows[0]
  await db.query(
    "UPDATE kb_sections SET body='malformed' WHERE revision=$1 AND id=$2",
    [revision, id],
  )
  try {
    const answer = await lessonLookup(db, ["LangGraph", "MCP"])
    expect(answer.citations.map(({ week }) => week)).toEqual([2])
    expect(answer.reply).toMatch(/MCP.*unavailable/i)
    expect(answer.reply).not.toMatch(/no documented lesson/i)
    expect((await lessonLookup(db, ["MCP"])).knowledgeStatus).toBe(
      "unavailable",
    )
  } finally {
    await db.query(
      "UPDATE kb_sections SET body=$3 WHERE revision=$1 AND id=$2",
      [revision, id, body],
    )
  }
})
