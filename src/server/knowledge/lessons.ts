import type { Pool } from "pg"
import { officialSource } from "@db/knowledge/schema"
import type { Citation, KnowledgeAnswer } from "@/server/knowledge"
import { skillKey } from "@/server/profile/extract"

const topicKey = (skill: string) =>
  skillKey(skill)
    .replace(/^model context protocol$/, "mcp")
    .replace(/^retrieval-augmented generation$/, "rag")

const topicPattern = (key: string) =>
  new RegExp(
    String.raw`(?<![\p{L}\p{N}_.+#])${RegExp.escape(key)}(?![\p{L}\p{N}_+#]|\.\w)`,
    "iu",
  )

// The import preserves the table header and unescapes pipes inside daily
// topics. Only the theme and teaching column can support a lesson claim.
const taughtTopics = ({ excerpt, week }: Citation) => {
  const [header, line] = excerpt.split("\n")
  if (
    !line?.startsWith("Week " + week + " | ") ||
    !header.includes("Daily topics") ||
    !header.includes("Weekly project")
  )
    return ""
  const [, theme, ...columns] = line.split(" | ")
  if (!theme || columns.length < 2) return ""
  const title = theme.replace(/ [A-Za-z]+ \d{1,2} [–—-] .+$/, "")
  return [title, ...columns.slice(0, -1)].join(" | ")
}

// Read the curriculum once for all skills. A single PostgreSQL statement pins
// the active revision even when an import finishes during this turn.
export const lessonLookup = async (
  db: Pool,
  skills: string[],
): Promise<KnowledgeAnswer> => {
  const usable = skills
    .slice(0, 32)
    .map((skill) => skill.trim())
    .filter(
      (skill) =>
        skill.length <= 96 &&
        /\p{L}/u.test(skill) &&
        /^[\p{L}\p{N} .#+/&()-]+$/u.test(skill),
    )
  if (!usable.length) {
    const reply = "Which listed skill should I check in the curriculum?"
    return {
      knowledgeStatus: "clarify",
      reply,
      clarification: reply,
      citations: [],
      evidence: [],
    }
  }
  const result = await db
    .query<Citation>(
      `SELECT s.revision, r.source, r.reviewed::text, s.id, s.heading, s.program,
            s.week, s.body AS excerpt
       FROM kb_revisions r JOIN kb_sections s ON s.revision = r.id
      WHERE r.active AND r.source = $1 AND s.week IS NOT NULL
        AND s.heading LIKE '% › 3.1 AI FDE Accelerator › Curriculum%'
      ORDER BY s.week, s.id
      LIMIT 33`,
      [officialSource],
    )
    .catch(() => null)
  const rows = result?.rows
  if (!rows?.length || rows.length > 32)
    return {
      knowledgeStatus: "unavailable",
      clarification: null,
      citations: [],
      evidence: [],
      reply:
        "The Alumnx Knowledge Base is temporarily unavailable. Please try again shortly.",
    }
  const { revision, source, reviewed } = rows[0]
  const citations = new Map<string, Citation>()
  const topics = Map.groupBy(usable, topicKey)
  const curriculum = rows.map((row) => ({ row, text: taughtTopics(row) }))
  const complete =
    curriculum.every(({ row, text }, i) => text && row.week === i + 1) &&
    curriculum.length >= 6
  const lines = Array.from(topics, ([key, [skill]]) => {
    const pattern = topicPattern(key)
    const lesson = curriculum.find((item) => pattern.test(item.text))?.row
    if (!lesson)
      return (
        skill +
        (complete
          ? " · No documented lesson in the reviewed curriculum."
          : " · Some curriculum evidence is unavailable. Please try again shortly.")
      )
    citations.set(lesson.id, lesson)
    return skill + " · " + lesson.program + " Week " + lesson.week + " (§3.1)"
  })
  if (usable.length !== skills.length)
    lines.push(
      "Some skill names could not be checked. Ask about them individually.",
    )
  return {
    examined: { revision, source, reviewed },
    reply: lines.join("\n"),
    citations: [...citations.values()],
    evidence: [...citations.keys()],
    knowledgeStatus: citations.size
      ? "found"
      : complete
        ? "missing"
        : "unavailable",
    clarification: null,
  }
}
