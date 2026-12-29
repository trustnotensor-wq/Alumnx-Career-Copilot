import { readFile } from "node:fs/promises"
import { importKnowledge, seedKnowledge } from "@/server/knowledge/import"
import { afterAll, beforeAll, expect, test } from "bun:test"
import { Pool } from "pg"
import { knowledgeSchema } from "@db/knowledge/schema"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a dedicated TEST_DATABASE_URL ending in _test")
const schema = "kb_" + crypto.randomUUID().replaceAll("-", "")
const pool = new Pool({ connectionString, options: "-c search_path=" + schema })

beforeAll(async () => {
  await pool.query("CREATE SCHEMA " + schema)
  await pool.query(knowledgeSchema)
})

afterAll(async () => {
  await pool.query("DROP SCHEMA " + schema + " CASCADE")
  await pool.end()
})

test("PostgreSQL rejects competing active revisions after repeat migrations", async () => {
  await pool.query(knowledgeSchema)
  await expect(
    pool.query(`
    INSERT INTO kb_revisions(id, reviewed, source, active)
    VALUES ('a',current_date,'official',true), ('b',current_date,'official',true)
  `),
  ).rejects.toMatchObject({ code: "23505" })
})

test("seed pins the official revision, headings, curriculum table and alumni attributions", async () => {
  const revision = await seedKnowledge(pool)
  expect(await seedKnowledge(pool)).toBe(revision)
  const { rows } = await pool.query(
    `SELECT id, heading, body, program, week FROM kb_sections WHERE revision=$1`,
    [revision],
  )
  const lesson = rows.find((row) => row.week === 2)
  expect({ ...lesson }).toMatchObject({
    id: "L134",
    heading:
      "3. Our programs and curriculum › 3.1 AI FDE Accelerator › Curriculum, week by week",
    program: "AI FDE Accelerator",
    body: expect.stringContaining(
      "Week | Theme and dates | Daily topics (Mon to Fri) | Weekly project and Saturday\nWeek 2 | Building AI Agents",
    ),
  })
  expect(lesson.body).toContain("LangChain, LangGraph")
  expect(rows.find((row) => row.week === 6).body).toContain(
    "Tool Integration with MCP",
  )
  expect(
    rows.find((row) => row.body.includes("Deepanshu Sonwane")).body,
  ).toContain("helped me move into an AI Engineer role")
  expect(rows.find((row) => row.body.includes("₹1,25,000")).program).toBe(
    "Personalised AI Mentorship",
  )
  expect(rows.every((row) => !row.body.includes("base64"))).toBeTrue()
  const { rows: active } = await pool.query(
    "SELECT id, reviewed::text, source FROM kb_revisions WHERE active",
  )
  expect(active).toEqual([
    {
      id: revision,
      reviewed: "2026-12-29",
      source:
        "https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/edit?usp=sharing",
    },
  ])
})

const snapshot = await readFile(
  new URL("../content/knowledge/alumnx.md", import.meta.url),
  "utf8",
)

test("failed reference lookups leave neither partial revisions nor a broken active KB", async () => {
  const current = await seedKnowledge(pool)
  for (const invalid of [
    "",
    snapshot.replace("LangGraph", "Other"),
    snapshot.replace("Week 6", "Week 2"),
    snapshot.replace(
      "founded by **Vijender Pochampally**",
      "founded by someone else",
    ),
  ]) {
    await expect(importKnowledge(pool, invalid, "2026-12-30")).rejects.toThrow(
      "Knowledge review failed",
    )
  }
  expect((await pool.query("SELECT id,active FROM kb_revisions")).rows).toEqual(
    [{ id: current, active: true }],
  )
})

test("switches preserve pinned old sections and older reviews cannot roll back the live revision", async () => {
  const original = await seedKnowledge(pool)
  const updated = await importKnowledge(
    pool,
    snapshot.replace("Building AI Agents", "Building AI Agents (revised)"),
    "2026-12-30",
  )
  expect(updated).not.toBe(original)
  await seedKnowledge(pool)
  await expect(
    importKnowledge(pool, snapshot + "\n", "2026-12-28"),
  ).rejects.toThrow("Older review")
  const { rows } = await pool.query(`
    SELECT r.id, active, body FROM kb_sections s JOIN kb_revisions r ON r.id=s.revision
    WHERE week=2 ORDER BY reviewed
  `)
  expect(rows).toEqual([
    {
      id: original,
      active: false,
      body: expect.stringContaining("Building AI Agents Jan"),
    },
    {
      id: updated,
      active: true,
      body: expect.stringContaining("Building AI Agents (revised) Jan"),
    },
  ])
})

test("activation requires the reference fee, cohort and attributed alumni story", async () => {
  for (const broken of [
    snapshot.replace("(Standard) | Engineers", "(Missing) | Engineers"),
    snapshot.replace("18 Jan to 26 Feb 2027", "Dates unavailable"),
    snapshot.replace("Deepanshu Sonwane", "Anonymous"),
  ]) {
    await expect(importKnowledge(pool, broken, "2026-12-31")).rejects.toThrow(
      "Knowledge review failed",
    )
  }
})

test("the bundled seed only accepts the reviewed Google Docs export", async () => {
  await expect(
    seedKnowledge(pool, snapshot + "\nChanged after review"),
  ).rejects.toThrow("Unreviewed knowledge snapshot")
  expect(await seedKnowledge(pool)).toBe(
    "50a1c1b8602f7b286cad32a2848a80ebf04a11be26252dbe6e8bc171a5383268",
  )
})
