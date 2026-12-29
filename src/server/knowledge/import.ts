import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { retrieve } from "@/server/knowledge/retrieve"
import type { Pool, PoolClient } from "pg"
import { officialSource } from "@db/knowledge/schema"

type Section = {
  id: string
  heading: string
  program: string | null
  week: number | null
  body: string
}

const plain = (line: string) =>
  line
    .replaceAll("*", "")
    .replace(/\\([.#+&|])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()

// The reviewed Google Docs export puts each paragraph or table row on one line.
const sections = (markdown: string) => {
  const rows: Section[] = []
  const path: string[] = []
  let header = ""
  const lines = markdown.split(/\r?\n/).map((line) => line.trim())
  for (const [i, line] of lines.entries()) {
    const title = line.match(/^(#+) (.+)$/)
    if (title) {
      path.length = title[1].length - 1
      path.push(plain(title[2]))
      continue
    }
    if (!line || !path.length || line.startsWith("[image")) {
      header = ""
      continue
    }
    const heading = path.join(" › ")
    const table = line.startsWith("|")
    if (table && /^\|[ :|-]+\|$/.test(line)) continue
    const text = plain(table ? line.slice(1, -1) : line)
    if (
      table &&
      lines[i + 1]?.startsWith("| :") &&
      lines[i + 2]?.startsWith("|")
    ) {
      header = text
      continue
    }
    if (path[1]?.startsWith("5.6 ") && text.startsWith("“")) {
      rows[rows.length - 1].body += "\n" + text
      continue
    }
    const program =
      path[1]?.startsWith("3.1 ") || text.startsWith("AI FDE Accelerator")
        ? "AI FDE Accelerator"
        : path[1]?.startsWith("3.2 ") ||
            text.startsWith("Personalised AI Mentorship")
          ? "Personalised AI Mentorship"
          : null
    const week = text.match(/^Week (\d+) \|/)
    rows.push({
      id: "L" + (i + 1),
      heading,
      program,
      week: week ? Number(week[1]) : null,
      body: header ? header + "\n" + text : text,
    })
  }
  return rows
}

// Exercise retrieval against the uncommitted sections before switching readers.
const review = async (db: PoolClient, revision: string, rows: Section[]) => {
  const checks = [
    [
      "How much is the Standard AI FDE Accelerator fee?",
      (row: Section) =>
        row.body.includes("(Standard)") && /₹[0-9,]+/.test(row.body),
    ],
    [
      "When does the AI FDE Accelerator cohort start and finish?",
      (row: Section) =>
        row.program === "AI FDE Accelerator" &&
        row.body.includes("weeks, live"),
    ],
    [
      "What did Deepanshu Sonwane say?",
      (row: Section) =>
        row.body.startsWith("Deepanshu Sonwane") && row.body.includes("“"),
    ],
    [
      "Who founded Alumnx?",
      (row: Section) => row.body.includes("founded by Vijender Pochampally"),
    ],
    [
      "Where do you teach LangGraph?",
      (row: Section) =>
        row.week === 2 && row.heading.includes("3.1 AI FDE Accelerator"),
    ],
    [
      "Which week covers MCP?",
      (row: Section) =>
        row.week === 6 && row.heading.includes("3.1 AI FDE Accelerator"),
    ],
  ] as const
  for (const [question, supports] of checks) {
    const match = await retrieve(db, revision, question, [])
    if (
      match.status !== "found" ||
      !rows.some((row) => match.ids.includes(row.id) && supports(row))
    )
      throw Error("Knowledge review failed for " + question)
  }
}

const digest = (markdown: string) =>
  createHash("sha256").update(markdown).digest("hex")

export const importKnowledge = async (
  pool: Pool,
  markdown: string,
  reviewed: string,
) => {
  const revision = digest(markdown)
  const rows = sections(markdown)
  const db = await pool.connect()
  try {
    await db.query("BEGIN")
    await db.query("LOCK TABLE kb_revisions IN SHARE ROW EXCLUSIVE MODE")
    const inserted = await db.query(
      "INSERT INTO kb_revisions(id,reviewed,source) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [revision, reviewed, officialSource],
    )
    if (inserted.rowCount) {
      const newer = await db.query(
        "SELECT 1 FROM kb_revisions WHERE active AND reviewed > $1",
        [reviewed],
      )
      if (newer.rowCount)
        throw Error("Older review cannot replace the active KB")
      await db.query(
        `INSERT INTO kb_sections(revision,id,heading,program,week,body)
        SELECT $1,* FROM jsonb_to_recordset($2)
        AS section(id text,heading text,program text,week int,body text)`,
        [revision, JSON.stringify(rows)],
      )
      await review(db, revision, rows)
      await db.query("UPDATE kb_revisions SET active=false WHERE active")
      await db.query("UPDATE kb_revisions SET active=true WHERE id=$1", [
        revision,
      ])
    }
    await db.query("COMMIT")
    return revision
  } catch (error) {
    await db.query("ROLLBACK")
    throw error
  } finally {
    db.release()
  }
}

// Pinned Markdown export of the participant guide's official Google Doc.
export const seedKnowledge = async (pool: Pool, snapshot?: string) => {
  const markdown =
    snapshot ??
    (await readFile(
      new URL("../../../content/knowledge/alumnx.md", import.meta.url),
      "utf8",
    ))
  if (
    digest(markdown) !==
    "50a1c1b8602f7b286cad32a2848a80ebf04a11be26252dbe6e8bc171a5383268"
  )
    throw Error("Unreviewed knowledge snapshot")
  return importKnowledge(pool, markdown, "2026-12-29")
}
