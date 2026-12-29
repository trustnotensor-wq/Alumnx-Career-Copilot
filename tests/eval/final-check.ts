import { strict as assert } from "node:assert"
import { createHash, randomUUID } from "node:crypto"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { createThreadsApi } from "@/server/threads/api"

type Case = { ask: string; prior?: string; facts?: string[]; line?: number }

// Frozen after the retrieval changes and before the first evaluation.
// Line references are from the supplied Alumnx overview.
const cases: Case[] = [
  {
    ask: "Where can I read Alumnx's practical guides on AI careers?",
    facts: ["alumnx.com/blog"],
    line: 58,
  },
  {
    ask: "Who gets a personal referral from Vijender after the Accelerator?",
    facts: ["top 10 graduates", "referral"],
    line: 216,
  },
  {
    ask: "What should a portfolio README explain according to Alumnx?",
    facts: ["problem", "design", "trade-offs"],
    line: 269,
  },
  {
    ask: "What do the cameras check on the capacitor conveyor belt in the Alumnx project?",
    facts: ["label", "count"],
    line: 384,
  },
  {
    ask: "Can my GitHub repository for the FDE Talent Hunt stay private?",
    facts: ["collaborator", "private"],
    line: 478,
  },
  {
    ask: "Does the Alumnx pet clinic WhatsApp agent accept photos and book appointments?",
    facts: ["photos", "book an appointment"],
    line: 351,
  },
  {
    prior: "Tell me about Alumnx's algorithmic trading project.",
    ask: "What programming language is it written in?",
    facts: ["Python"],
    line: 377,
  },
  {
    prior:
      "What does Alumnx recommend for students and freshers getting into AI?",
    ask: "What about early-career engineers with two years of experience?",
    facts: ["deployed projects", "associate FDE"],
    line: 328,
  },
  {
    prior: "How is my FDE Talent Hunt submission reviewed?",
    ask: "How will I receive that feedback?",
    facts: ["feedback", "email"],
    line: 470,
  },
  { ask: "How much is the monthly stipend for an Alumnx FDE intern?" },
  { ask: "What battery capacity in mAh does the Alumnx farm drone use?" },
  { ask: "Which laptop model is mandatory for the AI FDE Accelerator?" },
]
const digest = createHash("sha256").update(JSON.stringify(cases)).digest("hex")
assert.equal(
  digest,
  "030f8f2a8f9f11a314cb96996d1b65674fbc50f768ee700a6ccec41768d1c1c5",
)
const connectionString = process.env.TEST_DATABASE_URL
assert(connectionString && new URL(connectionString).pathname.endsWith("_test"))
const schema = "final_check_" + randomUUID().replaceAll("-", "")
const db = new Pool({
  connectionString,
  options: "-c search_path=" + schema,
  max: 3,
})
const api = createThreadsApi(db)
const base = "http://localhost/api/threads"
type Reply = {
  reply: string
  intent?: string
  status: string
  knowledgeStatus?: string
  citations?: {
    excerpt: string
    source: string
    heading: string
    revision: string
  }[]
}
const ask = async ({ prior, ask }: Case): Promise<Reply> => {
  const guest = await api(new Request(base))
  const cookie = guest.headers.get("set-cookie")?.split(";")[0]
  assert(cookie)
  const post = async (path: string, body: object) => {
    const response = await api(
      new Request(base + path, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    )
    assert(response.ok, "HTTP " + response.status)
    return response.json()
  }
  const { id } = await post("/current", {})
  const send = (text: string) =>
    post("/" + id + "/turns", { text, requestId: randomUUID() })
  if (prior) assert.equal((await send(prior)).status, "completed")
  return send(ask)
}
const normalize = (text: string) => text.replace(/\s+/g, " ").toLowerCase()
const measure = (sample: Case, result: Reply) => {
  const citations = result.citations ?? []
  if (!sample.facts)
    return (
      result.status === "completed" &&
      result.knowledgeStatus === "missing" &&
      !citations.length &&
      /couldn[’']t find/i.test(result.reply)
    )
  const evidence = normalize(citations.map(({ excerpt }) => excerpt).join(" "))
  return (
    result.status === "completed" &&
    result.knowledgeStatus === "found" &&
    citations.every(
      ({ revision, source }) =>
        revision &&
        source.startsWith(
          "https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/",
        ),
    ) &&
    sample.facts.every(
      (fact) =>
        evidence.includes(normalize(fact)) &&
        normalize(result.reply).includes(normalize(fact)),
    )
  )
}
try {
  await db.query("CREATE SCHEMA " + schema)
  try {
    await migrate(db)
    const results = []
    for (const sample of cases) {
      const reply = await ask(sample)
      const pass = measure(sample, reply)
      results.push(pass)
      console.log(
        JSON.stringify({
          ...sample,
          pass,
          status: reply.knowledgeStatus ?? reply.intent,
          reply: reply.reply,
          revisions: reply.citations?.map(({ revision }) => revision),
        }),
      )
    }
    console.log(results.filter(Boolean).length, "/", cases.length)
  } finally {
    await db.query("DROP SCHEMA " + schema + " CASCADE")
  }
} finally {
  await db.end()
}
