import { strict as assert } from "node:assert"
import { randomUUID } from "node:crypto"
import { Pool } from "pg"
import { knowledgeSchema } from "@db/knowledge/schema"
import { seedKnowledge } from "@/server/knowledge/import"

// Labels specify an imported section's original Markdown line and exact spans.
// Use both single-row and adjacent-row questions to exercise both boundaries.
type Label = [string, ...[number, ...string[]][]]
const labels: Label[] = [
  ["Alumnx founder", [29, "founded by Vijender Pochampally"]],
  [
    "custom corporate training",
    [55, "Corporate AI training", "Onsite in Hyderabad or online"],
  ],
  ["WhatsApp phone", [65, "Phone / WhatsApp", "99490 14298"]],
  [
    "Vijender enterprise consulting",
    [77, "Vijender", "consulting at Deloitte"],
  ],
  ["standard accelerator fee", [106, "Accelerator (Standard)", "₹20,060"]],
  ["Saturday demo day", [125, "AI Orchard Agent", "27 Feb 2027"]],
  ["LangGraph week", [134, "Week 2", "LangGraph"]],
  ["RAG chunking week", [136, "Week 4", "chunking strategies"]],
  ["MCP toolbox week", [138, "Week 6", "MCP Toolbox"]],
  ["priority support channels", [186, "WhatsApp and email", "6 months"]],
  ["portfolio projects", [269, "Two or three solid projects", "README"]],
  [
    "Ramu success story",
    [434, "Ramu Nukavarapu", "GlobalData", "assessment every evening"],
  ],
  [
    "standard placement support prices",
    [106, "Standard", "₹20,060"],
    [107, "Placement Support", "₹25,000"],
  ],
  [
    "assessment debugging hours",
    [123, "7:30 to 8 PM", "assessment"],
    [124, "5 to 7 PM", "debugging"],
  ],
  [
    "referral guarantee",
    [166, "top 10 graduates"],
    [168, "do not guarantee a job"],
  ],
  [
    "researchers PDFs retrieval quality",
    [362, "hundreds of PDFs"],
    [366, "evaluation of retrieval quality"],
  ],
]

type Row = { id: string; body: string }
type Span = { start: number; end: number }
const partition = (lengths: number[]) => {
  let start = 0
  return lengths.map((length) => {
    const chunk = { start, end: start + length }
    start = chunk.end
    return chunk
  })
}
const fixed = (size: number, width: number, first: number) => {
  const lengths = [first]
  for (let i = first; i < size; i += width)
    lengths.push(Math.min(width, size - i))
  return partition(lengths)
}
const connectionString = process.env.TEST_DATABASE_URL
assert(connectionString && new URL(connectionString).pathname.endsWith("_test"))
const schema = "chunk_eval_" + randomUUID().replaceAll("-", "")
const db = new Pool({
  connectionString,
  options: "-c search_path=" + schema,
  max: 2,
})
try {
  await db.query("CREATE SCHEMA " + schema)
  try {
    await db.query(knowledgeSchema)
    const revision = await seedKnowledge(db)
    const { rows } = await db.query<Row>(
      "SELECT id, body FROM kb_sections WHERE revision=$1 ORDER BY substring(id from 2)::int",
      [revision],
    )
    const parts = rows.map((row) => row.body.trim().split(/\s+/))
    const words = parts.flat()
    const structured = partition(parts.map((row) => row.length))
    const width = Math.round(words.length / parts.length)
    const arms = {
      fixed: fixed(words.length, width, width),
      shifted: fixed(words.length, width, Math.ceil(width / 2)),
      structured,
    }
    for (const chunks of Object.values(arms))
      assert.equal(chunks.at(-1)?.end, words.length)
    const locate = ([line, ...facts]: [number, ...string[]]) => {
      const row = rows.findIndex(({ id }) => id === "L" + line)
      assert(row >= 0, "Missing section " + line)
      const body = parts[row].join(" ")
      return facts.flatMap((fact) => {
        const offset = body.indexOf(fact)
        assert(offset >= 0, `Missing label at L${line}: ${fact}`)
        const first =
          structured[row].start +
          (body.slice(0, offset).match(/ /g)?.length ?? 0)
        return fact.split(" ").map((_, n) => first + n)
      })
    }
    const probes = labels.map(([query, ...facts]) => ({
      query,
      positions: facts.flatMap(locate),
    }))
    console.log(
      JSON.stringify({
        revision,
        words: words.length,
        width,
        arms: Object.keys(arms),
        probes: probes.length,
      }),
    )
    for (const [arm, chunks] of Object.entries(arms)) {
      const texts = chunks.map(({ start, end }) =>
        words.slice(start, end).join(" "),
      )
      assert.equal(texts.join(" "), words.join(" "))
      const { rows: ranked } = await db.query<{ query: string; ids: number[] }>(
        `
        WITH docs AS MATERIALIZED (
          SELECT ord::int-1 AS id,to_tsvector('simple',body) AS doc
          FROM unnest($1::text[]) WITH ORDINALITY AS d(body,ord)
        )
        SELECT q AS query,ARRAY(
          SELECT id FROM docs WHERE doc @@ websearch_to_tsquery('simple',q)
          ORDER BY ts_rank_cd(doc,websearch_to_tsquery('simple',q)) DESC,id LIMIT 3
        ) AS ids FROM unnest($2::text[]) q
      `,
        [texts, probes.map(({ query }) => query.split(" ").join(" OR "))],
      )
      let top1 = 0,
        top3 = 0,
        context = 0,
        capped = 0
      for (const { query, positions } of probes) {
        const ids = ranked.find(
          (row) => row.query === query.split(" ").join(" OR "),
        )!.ids
        const returned = ids.map((id) => chunks[id])
        const covers = (spans: Span[]) =>
          positions.every((p) =>
            spans.some(({ start, end }) => start <= p && p < end),
          )
        const one = covers(returned.slice(0, 1))
        const three = covers(returned)
        // Secondary sensitivity check. Keep the same ranking and read at most
        // three fixed windows worth of whitespace-delimited words, in order.
        let remaining = 3 * width
        const withinBudget = covers(
          returned.map(({ start, end }) => {
            const length = Math.min(end - start, remaining)
            remaining -= length
            return { start, end: start + length }
          }),
        )
        capped += Number(withinBudget)
        const size = returned.reduce((n, s) => n + s.end - s.start, 0)
        top1 += Number(one)
        top3 += Number(three)
        context += size
        console.log(
          JSON.stringify({ arm, query, one, three, size, ids, withinBudget }),
        )
      }
      console.log(
        JSON.stringify({
          arm,
          count: chunks.length,
          top1,
          top3,
          context,
          capped,
        }),
      )
    }
  } finally {
    await db.query("DROP SCHEMA " + schema + " CASCADE")
  }
} finally {
  await db.end()
}
