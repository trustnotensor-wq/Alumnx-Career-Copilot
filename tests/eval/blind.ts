import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { Pool } from "pg"
import { officialSource } from "@db/knowledge/schema"
import { migrate } from "@db/threads/migrate"
import { createThreadsApi } from "@/server/threads/api"

type Sample = {
  ask: string
  prior?: string[]
  lines?: number[]
  facts?: string[]
}
type Turn = {
  status: string
  knowledgeStatus?: string
  reply: string
  citations?: {
    id: string
    source: string
    revision: string
    excerpt: string
  }[]
  attempts: { source: string; result: string; cost: number }[]
}
const sets = [
  ["--release", "release-questions"],
  ["--audit", "audit-questions"],
  ["--independent", "independent"],
] as const
const selected = sets.filter(([flag]) => process.argv.includes(flag))
assert(selected.length <= 1, "Select a single question set")
const fixture = selected.at(0)?.[1] ?? "blind"
const raw = await Bun.file(
  new URL(`../fixtures/${fixture}.json`, import.meta.url),
).text()
const digest = createHash("sha256").update(raw).digest("hex")
assert.equal(
  digest,
  {
    independent: "1e03f500874ad8f78f3fe2a7ae58651accfbd65040eb5729b97544db02febded",
    "audit-questions": "e6610db318052553f6f59c35c50374d7d0d2482d4f2e007aa782e709c6246223",
    "release-questions": "a3430a16d09e6115f84a3c14e4313ef5eecf125897fe774ba1cc58dfbbf2363d",
    blind: "296b86d0c2fcd781a7ccb70d68ed336f09669c45847ecc6cf11977e6cc5c2dca",
  }[fixture],
)
const revision =
  "50a1c1b8602f7b286cad32a2848a80ebf04a11be26252dbe6e8bc171a5383268"
const samples: Sample[] = JSON.parse(raw)
const live = process.argv.includes("--live")
const hosted = process.argv.includes("--hosted")
if (hosted && !live)
  throw new Error(
    "Use --live with --hosted. This replay may incur Gemini charges.",
  )
const origin = hosted
  ? "https://alumnx-career-copilot.vercel.app"
  : "http://localhost:3000"
const endpoint = origin + "/api/threads"
const normalize = (value: string) =>
  value.toLowerCase().replace(/\s+/g, " ").trim()

// Exact anchors apply to the pinned reviewed snapshot. Each key fact must
// appear in both the answer and evidence from an acceptable source line.
const score = (sample: Sample, turn: Turn) => {
  const citations = turn.citations ?? []
  if (!sample.lines) {
    if (
      turn.knowledgeStatus === "missing" &&
      !citations.length &&
      /couldn[’']t find/i.test(turn.reply)
    )
      return "abstained"
    return turn.knowledgeStatus === "found" || citations.length
      ? "unsupportedAnswer"
      : "otherNonAnswer"
  }
  if (turn.knowledgeStatus !== "found" || !citations.length)
    return "retrievalMiss"
  if (
    !citations.every(
      (c) =>
        c.source === officialSource &&
        c.revision === revision &&
        sample.lines!.some((n) => c.id === "L" + n),
    )
  )
    return "wrongCitation"
  const answer = normalize(turn.reply)
  return sample.facts!.every(
    (f) =>
      answer.includes(normalize(f)) &&
      citations.some((c) => normalize(c.excerpt).includes(normalize(f))),
  )
    ? "supportedCorrect"
    : "missingFact"
}

const evaluateBlind = async (send: (request: Request) => Promise<Response>) => {
  const totals: Record<string, number> = {
    supportedCorrect: 0,
    retrievalMiss: 0,
    wrongCitation: 0,
    missingFact: 0,
    abstained: 0,
    unsupportedAnswer: 0,
    otherNonAnswer: 0,
  }
  let calls = 0,
    usd = 0
  for (const [index, sample] of samples.entries()) {
    const guest = await send(new Request(endpoint, { redirect: "error" }))
    assert(guest.ok)
    if (live) assert(guest.headers.get("x-career-mode") === "measured")
    const cookie = guest.headers.get("set-cookie")?.split(";")[0]
    assert(cookie)
    const headers = { cookie, origin, "content-type": "application/json" }
    const post = async (path: string, body: object) => {
      const response = await send(
        new Request(endpoint + path, {
          method: "POST",
          headers,
          redirect: "error",
          body: JSON.stringify(body),
        }),
      )
      assert(response.ok, "HTTP " + response.status)
      return response.json()
    }
    const { id } = await post("/current", {})
    assert(/^[0-9a-f-]{36}$/.test(id))
    const ask = async (text: string): Promise<Turn> => {
      if (live) assert(calls < 60 && usd < 0.05, "Live replay stop threshold")
      const turn: Turn = await post("/" + id + "/turns", {
        text,
        requestId: randomUUID(),
      })
      assert(turn.status === "completed")
      for (const receipt of turn.attempts) {
        assert(receipt.source === (live ? "measured" : "simulated"))
        if (live) {
          assert(receipt.result === "success" && Number.isFinite(receipt.cost))
          usd += receipt.cost
        }
        calls++
      }
      return turn
    }
    try {
      for (const prior of sample.prior ?? []) await ask(prior)
      const result = score(sample, await ask(sample.ask))
      totals[result]++
      if (process.argv.includes("--details"))
        console.log({ case: index + 1, result })
    } finally {
      const removed = await send(
        new Request(endpoint + "/" + id, {
          method: "DELETE",
          headers,
          redirect: "error",
        }),
      )
      assert.equal(removed.status, 204)
    }
  }
  const correct = totals.supportedCorrect + totals.abstained
  console.log(
    JSON.stringify({
      digest,
      mode: live ? "live" : "simulated",
      correct,
      total: samples.length,
      ...totals,
      calls,
      estimatedUSD: live ? usd.toFixed(7) : undefined,
    }),
  )
  if (correct !== samples.length) process.exitCode = 1
}
const offline = async () => {
  const connectionString = process.env.TEST_DATABASE_URL
  assert(
    connectionString && new URL(connectionString).pathname.endsWith("_test"),
  )
  const schema = "blind_" + randomUUID().replaceAll("-", "")
  const db = new Pool({
    connectionString,
    options: "-c search_path=" + schema,
    max: 3,
  })
  try {
    await db.query("CREATE SCHEMA " + schema)
    try {
      await migrate(db)
      // Validate that every supported label is attainable from the pinned
      // source without passing any expected answer to the application.
      const { rows } = await db.query<{ id: string; excerpt: string }>(
        "SELECT id,body AS excerpt FROM kb_sections WHERE revision=$1",
        [revision],
      )
      for (const sample of samples) {
        if (!sample.lines) continue
        const citations = rows
          .filter((row) => sample.lines!.some((n) => row.id === "L" + n))
          .map((row) => ({ ...row, source: officialSource, revision }))
        assert.equal(
          score(sample, {
            status: "completed",
            knowledgeStatus: "found",
            citations,
            attempts: [],
            reply: citations.map((c) => c.excerpt).join("\n"),
          }),
          "supportedCorrect",
        )
      }
      await evaluateBlind(createThreadsApi(db))
    } finally {
      await db.query("DROP SCHEMA " + schema + " CASCADE")
    }
  } finally {
    await db.end()
  }
}
if (live) await evaluateBlind((request) => fetch(request))
else await offline()
