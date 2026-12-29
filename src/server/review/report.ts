import type { Pool } from "pg"
import type { Attempt } from "@/server/model"
import type { Rating } from "@/features/chat/use-rating"
import { summarizeUsage } from "@/features/usage/summary"

type Row = {
  conversation: string
  state: string
  category: string
  elapsed: number | null
  human: Rating | null
  inferred: Rating | null
  waiting: boolean
  evidence: string[]
  retrieval: string | null
  jobs: string | null
  matches: number | null
  tools: { tool: string; result: string; ms: number }[]
  attempts: Attempt[]
}

const distribution = (rows: Row[], source: "human" | "inferred") => {
  const counts = { happy: 0, neutral: 0, unhappy: 0, total: 0 }
  for (const row of rows) {
    const vote = row[source]
    if (vote) {
      counts[vote]++
      counts.total++
    }
  }
  return counts
}

const usage = (rows: Row[]) =>
  summarizeUsage(rows.flatMap((row) => row.attempts)).map(
    ({ label, total, tokens, stages }) => ({ label, total, tokens, stages }),
  )

// Explicit projection. No transcript, attachment, raw model IDs or search arguments.
export const report = async (pool: Pool) => {
  const { rows } = await pool.query<Row>(`
    SELECT left(encode(sha256(t.thread_id::text::bytea),'hex'),12) AS conversation,
      CASE WHEN t.status='pending' AND t.deadline<now() THEN 'expired' ELSE t.status END AS state,
      COALESCE(t.decision->>'intent','other') AS category,
      round(extract(epoch FROM (t.finished_at-t.created_at))*1000)::int AS elapsed,
      f.rating AS human, CASE WHEN f.rating IS NULL THEN s.rating END AS inferred,
      COALESCE(f.rating IS NULL AND s.status IN ('pending','running'),false) AS waiting,
      ARRAY(SELECT left(c->>'id',48) FROM jsonb_array_elements(t.decision->'citations') c LIMIT 6) AS evidence,
      t.decision->>'knowledgeStatus' AS retrieval,
      t.decision#>>'{jobSearch,status}' AS jobs,
      jsonb_array_length(t.decision->'jobs') AS matches,
      COALESCE(t.tool_trace,'[]') AS tools,
      COALESCE((SELECT jsonb_agg(a.detail ORDER BY a.detail->>'stage', (a.detail->>'attempt')::int)
        FROM model_attempts a WHERE a.turn_id=t.id),'[]') AS attempts
    FROM turns t LEFT JOIN feedback f ON f.turn_id=t.id LEFT JOIN sentiment s ON s.turn_id=t.id
    ORDER BY t.seq DESC LIMIT 1000`)
  const replies = rows.filter((row) => row.state === "completed")
  const human = distribution(replies, "human"),
    inferred = distribution(replies, "inferred")
  const sentimentSource = (row: Row) =>
    row.attempts.find(
      (attempt) =>
        attempt.stage === "sentiment" && attempt.result === "success",
    )?.source
  const simulated = distribution(
    replies.filter((row) => sentimentSource(row) === "simulated"),
    "inferred",
  )
  const measured = distribution(
    replies.filter((row) => sentimentSource(row) === "measured"),
    "inferred",
  )
  const waiting = replies.filter((row) => row.waiting).length
  const times = rows
    .flatMap((row) => (row.elapsed === null ? [] : [row.elapsed]))
    .sort((a, b) => a - b)
  return {
    count: rows.length,
    completed: replies.length,
    human,
    inferred,
    simulated,
    measured,
    waiting,
    unknown: replies.length - human.total - inferred.total - waiting,
    p95: times[Math.ceil(times.length * 0.95) - 1] ?? null,
    timed: times.length,
    usage: usage(rows),
    categories: Array.from(
      Map.groupBy(rows, (r) => r.category),
      ([name, items]) => ({
        name,
        count: items.length,
        usage: usage(items),
      }),
    ).sort((a, b) => b.count - a.count),
    conversations: Array.from(
      Map.groupBy(rows, (r) => r.conversation),
      ([code, items]) => ({
        code,
        usage: usage(items),
        turns: items.map(({ attempts, ...row }) => ({
          ...row,
          tools: row.tools.map(({ tool, result, ms }) => ({
            tool,
            result,
            ms,
          })),
          assessmentSource: row.inferred
            ? sentimentSource({ ...row, attempts })
            : undefined,
          usage: usage([{ ...row, attempts }]),
          calls: attempts.map(
            ({ stage, attempt, result, latencyMs, source }) => ({
              stage,
              attempt,
              result,
              latencyMs,
              source,
            }),
          ),
        })),
      }),
    ),
  }
}
export type Report = Awaited<ReturnType<typeof report>>
