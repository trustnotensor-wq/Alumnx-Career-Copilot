// Opt-in release check. Never pass a real résumé, customer session or secrets.
import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import type { Turn } from "@/features/chat/use-chat"
import type { Preferences } from "@/server/jobs/preferences"
import type { RankedJob } from "@/server/jobs/rank"
import { isPortalLink } from "@/server/jobs/portal-link"
import { officialSource } from "@db/knowledge/schema"

type Reply = Turn & {
  knowledgeStatus?: string
  preferences?: Preferences
  jobs?: RankedJob[]
  cards?: string[]
}

assert(
  process.argv.includes("--live") && process.argv.includes("--hosted"),
  "Needs --live --hosted. Sends a fictional PDF and makes billable requests.",
)
const pdf = await Bun.file(
  new URL("../fixtures/resume/candidate.pdf", import.meta.url),
).bytes()
assert.equal(
  createHash("sha256").update(pdf).digest("hex"),
  "37b5fd48a05284bbacde8f09f5aed92e1b56f340de17fc82ed79c04e3c3c3283",
)

const origin = "https://alumnx-career-copilot.vercel.app"
const root = origin + "/api/threads"
const guest = await fetch(root, { redirect: "error" })
assert(guest.ok && guest.headers.get("x-career-mode") === "measured")
const cookie = guest.headers.get("set-cookie")?.split(";")[0]
assert(cookie && cookie.startsWith("career_guest="))
const send = async (path: string, method: string, data?: object) => {
  const file = data instanceof Uint8Array
  const headers: Record<string, string> = { origin, cookie }
  if (file) {
    headers["content-type"] = "application/pdf"
    headers["x-resume-consent"] = "true"
    headers["x-resume-type"] = "pdf"
    headers["x-request-id"] = randomUUID()
  } else if (data) headers["content-type"] = "application/json"
  return fetch(root + path, {
    method,
    headers,
    body: file ? pdf : JSON.stringify(data),
    redirect: "error",
    signal: AbortSignal.timeout(35_000),
  })
}
const opened = await send("", "POST", {})
assert.equal(opened.status, 201)
const { id } = await opened.json()
assert(/^[a-f\d-]{36}$/.test(id))
const path = "/" + id
const ids = new Set<string>()
let calls = 0
let usd = 0
const ask = async (text: string | typeof pdf, requestId = randomUUID()) => {
  assert(calls < 6 && usd < 0.01, "Reached foreground replay stop threshold")
  const body = typeof text === "string" ? { text, requestId } : text
  const result = await send(path + "/turns", "POST", body)
  assert.equal(result.status, 200)
  const turn: Reply = await result.json()
  assert(turn.status === "completed" && turn.attempts)
  if (!ids.has(turn.id)) {
    ids.add(turn.id)
    for (const attempt of turn.attempts) {
      assert(attempt.source === "measured" && attempt.result === "success")
      assert(attempt.cost !== null && Number.isFinite(attempt.cost))
      calls++
      usd += attempt.cost
    }
  }
  return turn
}

try {
  for (const [text, topic, week] of [
    ["Where do you teach LangGraph?", "LangGraph", 2],
    ["And MCP?", "MCP", 6],
  ] as const) {
    const turn = await ask(text)
    assert(turn.citations?.some((c) =>
      c.source === officialSource && c.week === week && c.excerpt.includes(topic),
    ))
  }
  const unknown = await ask("And pytest?")
  assert(unknown.knowledgeStatus === "missing" && !unknown.citations?.length)
  const upload = await ask(pdf)
  assert.equal(upload.profile?.experienceMonths, 36)
  assert(upload.attempts?.some((a) => a.stage === "extraction"))

  const query = "Find Python jobs in Bengaluru"
  const requestId = randomUUID()
  const first = await ask(query, requestId)
  const snapshot = first.snapshot
  assert(snapshot?.coverage === "Searched by keyword and résumé.")
  assert.equal((await ask(query, requestId)).id, first.id)
  const pool = [
    ...(first.jobs ?? []), ...snapshot.remaining,
    ...snapshot.uncertain, ...snapshot.excluded,
  ]
  const links = new Map(pool.map((j) => [j.id, j.url]))
  assert.equal(links.size, pool.length)
  assert(pool.every((j) => isPortalLink(j.url)))
  const saved = async (text: string) => {
    const turn = await ask(text)
    assert.equal(turn.retrievedAt, snapshot.retrievedAt)
    assert.equal(turn.attempts?.length, 0)
    return turn
  }
  const preview = await saved("What if I include Hyderabad?")
  assert.equal(preview.preferences?.confirmed.city, "Bengaluru")
  const both = "Bengaluru or Hyderabad"
  assert.equal(preview.preferences?.proposed?.city, both)
  const why = await saved("Show me what changed and why.")
  assert.deepEqual(why.comparison, preview.comparison)
  const apply = await saved("Apply that change.")
  assert.equal(apply.preferences?.confirmed.city, both)
  assert.deepEqual(apply.cards, preview.cards)
  const jobs = apply.jobs ?? []
  assert(jobs.length <= 3)
  for (const job of jobs) {
    assert(job.reasons.length && job.checks.every((c) => c.startsWith("Pass")))
    assert(links.get(job.id) === job.url)
  }
  if (jobs.length) {
    const gaps = await saved("What skills am I missing for these jobs?")
    assert.deepEqual(gaps.gapReport?.jobs.map((j) => j.id), apply.cards)
    await saved("Which skill should I learn first and why?")
    await saved("Does Alumnx teach these skills?")
    await saved("Where exactly in the curriculum?")
  }
  const undo = await saved("Undo that change.")
  assert.equal(undo.preferences?.confirmed.city, "Bengaluru")
  assert.deepEqual(undo.cards, first.cards)
  const vote = await send(path + "/feedback", "POST", {
    turnId: undo.id, rating: "happy",
  })
  assert.equal(vote.status, 200)
  const reopened = await send(path, "GET")
  assert.equal(reopened.status, 200)
  const { turns }: { turns: Reply[] } = await reopened.json()
  assert.deepEqual(turns.map((t) => t.id), [...ids])
  assert.equal(turns.at(-1)?.rating, "happy")
  console.log({
    turns: turns.length, listings: pool.length, original: first.cards?.length,
    expanded: jobs.length, gaps: jobs.length ? "checked" : "skipped, no fits",
    foregroundCalls: calls, estimatedUSD: usd.toFixed(7),
  })
} finally {
  assert.equal((await send(path, "DELETE")).status, 204)
}
