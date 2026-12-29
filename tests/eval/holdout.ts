import { strict as assert } from "node:assert"
import { createHash, randomUUID } from "node:crypto"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { createThreadsApi } from "@/server/threads/api"

type Case = { ask: string; prior?: string; facts?: string[]; line?: number }

// Frozen before any evaluation. Source lines refer to the supplied overview.
const cases: Case[] = [
  {
    ask: "Can Alumnx run a custom corporate AI workshop at our Hyderabad office?",
    facts: ["onsite", "Hyderabad", "custom"],
    line: 55,
  },
  {
    ask: "Which consulting firm did Vijender work at before leading product teams?",
    facts: ["Deloitte"],
    line: 77,
  },
  {
    ask: "What is the Saturday capstone project called in the AI FDE Accelerator?",
    facts: ["AI Orchard Agent"],
    line: 125,
  },
  {
    ask: "Which week in the Accelerator deals with Graph RAG?",
    facts: ["Week 5", "Graph RAG"],
    line: 137,
  },
  {
    ask: "In the Alumnx success stories, which company hired Ramu Nukavarapu?",
    facts: ["Ramu Nukavarapu", "GlobalData"],
    line: 434,
  },
  {
    ask: "How many minutes a day does Alumnx recommend studying alongside a full-time job?",
    facts: ["60 to 90", "minutes"],
    line: 287,
  },
  {
    prior: "Who is Personalised AI Mentorship designed for?",
    ask: "How long do I get priority support with that?",
    facts: ["6 months", "priority support"],
    line: 186,
  },
  {
    prior: "What time are the weekday Accelerator classes?",
    ask: "And what hours are set aside for debugging help?",
    facts: ["11 AM to 1 PM", "5 to 7 PM"],
    line: 124,
  },
  {
    prior: "What will we build in Week 2 of the AI FDE Accelerator?",
    ask: "And the project for the following week?",
    facts: ["Week 3", "Agentic App"],
    line: 135,
  },
  {
    ask: "What is the minimum attendance percentage for the Accelerator certificate?",
  },
  {
    ask: "Does Alumnx offer a discount for three colleagues enrolling together?",
  },
  { ask: "What was the valuation of Alumnx AI Labs after its seed round?" },
]

const digest = createHash("sha256").update(JSON.stringify(cases)).digest("hex")
assert.equal(
  digest,
  "6adf183e78482903dddae20b498336a0b8aa347ddc0ad68302ba0fff7e84cd57",
)
const connectionString = process.env.TEST_DATABASE_URL
assert(connectionString && new URL(connectionString).pathname.endsWith("_test"))
const schema = "holdout_" + randomUUID().replaceAll("-", "")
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
    if (!results.every(Boolean)) process.exitCode = 1
  } finally {
    await db.query("DROP SCHEMA " + schema + " CASCADE")
  }
} finally {
  await db.end()
}
