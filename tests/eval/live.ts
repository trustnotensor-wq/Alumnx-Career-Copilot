// Opt-in HTTP replay. Never import the app's credentials into requests.
import assert from "node:assert/strict"
import { development, heldOut, type Example } from "@tests/fixtures/knowledge"
import { officialSource } from "@db/knowledge/schema"

const origin = process.argv.includes("--hosted")
  ? "https://alumnx-career-copilot.vercel.app"
  : "http://localhost:3000"
const url = origin + "/api/threads"
const paid = process.argv.includes("--live")
assert(paid, "Explicit --live required. This replay may incur Gemini charges.")
let calls = 0
let usd = 0
let correct = 0
let abstentions = 0
let modelAnswers = 0
let verbatimAnswers = 0

const replay = async (example: Example) => {
  const guest = await fetch(url, { redirect: "error" })
  assert.equal(guest.headers.get("x-career-mode"), "measured")
  const cookie = guest.headers.get("set-cookie")?.split(";")[0]
  assert(cookie)
  const headers = { cookie, origin, "content-type": "application/json" }
  const post = async (path: string, payload: object) => {
    const response = await fetch(url + path, {
      method: "POST",
      headers,
      redirect: "error",
      body: JSON.stringify(payload),
    })
    assert(response.ok, "Unexpected HTTP status " + response.status)
    return response.json()
  }
  const { id } = await post("/current", {})
  assert.match(id, /^[0-9a-f-]{36}$/)
  const ask = async (text: string) => {
    assert(usd < 0.05 && calls < 60, "Live replay stop threshold")
    const turn = await post("/" + id + "/turns", {
      text,
      requestId: crypto.randomUUID(),
    })
    assert.equal(turn.status, "completed")
    for (const receipt of turn.attempts) {
      assert.equal(receipt.source, "measured")
      assert.equal(receipt.result, "success")
      assert(Number.isFinite(receipt.cost))
      calls++
      usd += receipt.cost
    }
    return turn
  }
  try {
    if (example.prior) await ask(example.prior)
    const turn = await ask(example.question)
    console.log({
      intent: turn.intent,
      knowledge: turn.knowledgeStatus,
      calls: turn.attempts.map((a: { stage: string }) => a.stage),
      citations: turn.citations?.map((c: { id: string }) => c.id),
    })
    if (!example.section) {
      const ok =
        turn.knowledgeStatus === "missing" &&
        !turn.citations?.length &&
        turn.reply.includes(
          "I couldn’t find that in the Alumnx Knowledge Base.",
        )
      if (ok) abstentions++
      return ok
    }
    type Quote = {
      source: string
      revision: string
      week: number
      excerpt: string
      heading: string
    }
    const citations: Quote[] = turn.citations ?? []
    const evidence = citations.map((c) => c.excerpt).join("\n")
    const answered = turn.attempts.some(
      (a: { stage: string }) => a.stage === "answering",
    )
    // Keep provider coverage visible separately. A deterministic response
    // must reproduce the complete returned evidence in its original order.
    const exact = turn.reply === citations.map((c) => c.excerpt).join("\n\n")
    const supported =
      turn.knowledgeStatus === "found" &&
      citations.length > 0 &&
      (answered || exact) &&
      citations.every(
        (c) =>
          c.source === officialSource &&
          c.revision ===
            "50a1c1b8602f7b286cad32a2848a80ebf04a11be26252dbe6e8bc171a5383268" &&
          example.section!.test(c.heading) &&
          (!example.week || c.week === example.week),
      ) &&
      example.facts!.every((f) => f.test(evidence) && f.test(turn.reply))
    if (supported && answered) modelAnswers++
    if (supported && !answered) verbatimAnswers++
    return supported
  } finally {
    const removed = await fetch(url + "/" + id, {
      method: "DELETE",
      headers,
      redirect: "error",
    })
    assert.equal(removed.status, 204)
  }
}

for (const example of [...development, ...heldOut]) {
  const ok = await replay(example)
  if (ok) correct++
  console.log(ok ? "PASS" : "MISS", example.question)
}
const originalCheck = abstentions + modelAnswers
console.log({
  correct,
  abstentions,
  modelAnswers,
  verbatimAnswers,
  originalCheck,
  calls,
  estimatedUSD: usd.toFixed(7),
})
if (
  correct < 24 ||
  !modelAnswers ||
  (process.argv.includes("--require-answering") && originalCheck < 24)
)
  process.exitCode = 1
