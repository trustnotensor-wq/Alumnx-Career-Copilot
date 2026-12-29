import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { createThreadsApi } from "@/server/threads/api"

type Example = {
  question: string
  prior?: string
  section?: RegExp
  facts?: RegExp[]
  week?: number
}

// Each split contains six direct questions, three independent continuations
// and three unsupported requests, labeled against the reviewed Alumnx overview.
const development: Example[] = [
  {
    question: "Who founded Alumnx AI Labs?",
    section: /About (Alumnx|Vijender)/i,
    facts: [/Vijender Pochampally/i],
  },
  {
    question: "How much is the Standard AI FDE Accelerator fee?",
    section: /programs and curriculum/i,
    facts: [/Standard/i, /₹20,060/],
  },
  {
    question: "When does the AI FDE Accelerator cohort start and finish?",
    section: /3\.1\b/,
    facts: [/18 Jan/i, /26 Feb 2027/i],
  },
  {
    question: "Where do you teach LangGraph?",
    section: /3\.1\b/,
    facts: [/LangGraph/i],
    week: 2,
  },
  {
    question: "What role did Deepanshu Sonwane land?",
    section: /5\.6\b/,
    facts: [
      /Deepanshu Sonwane/i,
      /Artificial Intelligence Engineer/i,
      /DataBeat/i,
    ],
  },
  {
    question: "What is the Alumnx support email?",
    section: /Contact/i,
    facts: [/support@alumnx\.com/i],
  },
  {
    prior: "Where do you teach LangGraph?",
    question: "And MCP?",
    section: /3\.1\b/,
    facts: [/\bMCP\b/],
    week: 6,
  },
  {
    prior: "How much is the Standard AI FDE Accelerator fee?",
    question: "And with placement support?",
    section: /programs and curriculum/i,
    facts: [/Placement Support/i, /₹25,000/],
  },
  {
    prior: "When does the AI FDE Accelerator cohort start and finish?",
    question: "And how long is it?",
    section: /3\.1\b/,
    facts: [/6[- ]weeks?/i],
  },
  { question: "Which week covers pytest?" },
  { question: "What is the Alumnx cancellation fee?" },
  { question: "What salary does Alumnx guarantee every graduate?" },
]

const heldOut: Example[] = [
  {
    question: "Where is the Alumnx office?",
    section: /Contact/i,
    facts: [/Kondapur/i, /Hyderabad/i],
  },
  {
    question: "Where did Vijender do his B.Tech?",
    section: /About Vijender/i,
    facts: [/IIT Guwahati/i, /B\.Tech/i],
  },
  {
    question: "How much does Personalised AI Mentorship cost?",
    section: /programs and curriculum/i,
    facts: [/₹1,25,000/],
  },
  {
    question: "How many leaders can join a mentorship cohort?",
    section: /3\.2\b/,
    facts: [/5 leaders per cohort/i],
  },
  {
    question: "Which week teaches vector embeddings?",
    section: /3\.1\b/,
    facts: [/Vector Embeddings/i],
    week: 4,
  },
  {
    question: "Which company hired alumnus Vishal Pund?",
    section: /5\.6\b/,
    facts: [/Vishal Pund/i, /Pi-Labs/i],
  },
  {
    prior: "Where do you teach MCP?",
    question: "What about CrewAI?",
    section: /3\.1\b/,
    facts: [/CrewAI/i],
    week: 2,
  },
  {
    prior: "What is the placement support plan fee for the AI FDE Accelerator?",
    question: "What about Standard?",
    section: /programs and curriculum/i,
    facts: [/Standard/i, /₹20,060/],
  },
  {
    prior: "How much is the Personalised AI Mentorship?",
    question: "How big is each cohort?",
    section: /3\.2\b/,
    facts: [/5 leaders per cohort/i],
  },
  { question: "When will the 2030 Alumnx cohort start?" },
  { question: "Which week teaches Kubernetes?" },
  { question: "What was the founder's GPA at IIT Guwahati?" },
]

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a dedicated TEST_DATABASE_URL ending in _test")
const schema = "benchmark_" + crypto.randomUUID().replaceAll("-", "")
const pool = new Pool({
  connectionString,
  options: "-c search_path=" + schema,
  max: 4,
})
const api = createThreadsApi(pool)
beforeAll(async () => {
  await pool.query("CREATE SCHEMA " + schema)
  await migrate(pool)
})
afterAll(async () => {
  await pool.query("DROP SCHEMA " + schema + " CASCADE")
  await pool.end()
})

const ask = async ({ question, prior }: Example) => {
  const endpoint = "http://localhost/api/threads"
  const guest = await api(new Request(endpoint))
  const cookie = guest.headers.get("set-cookie")!.split(";")[0]
  const post = async (path: string, body: object) => {
    const response = await api(
      new Request(endpoint + path, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    )
    expect(response.ok).toBeTrue()
    return response.json()
  }
  const { id } = await post("", {})
  const send = (text: string) =>
    post("/" + id + "/turns", { text, requestId: crypto.randomUUID() })
  if (prior) await send(prior)
  return send(question)
}

for (const [label, examples] of Object.entries({ development, heldOut })) {
  describe(label, () => {
    for (const example of examples) {
      test(example.question, async () => {
        const turn = await ask(example)
        expect(turn.status).toBe("completed")
        if (!example.section) {
          expect(turn.knowledgeStatus).toBe("missing")
          expect(turn.reply).toContain(
            "I couldn’t find that in the Alumnx Knowledge Base.",
          )
          expect(turn.citations ?? []).toHaveLength(0)
          return
        }
        expect(turn.knowledgeStatus).toBe("found")
        expect(turn.citations.length).toBeGreaterThan(0)
        for (const citation of turn.citations) {
          expect(citation.id).toBeTruthy()
          expect(citation.revision).toBeTruthy()
          expect(citation.reviewed).toMatch(/^\d{4}-\d{2}-\d{2}/)
          expect(citation.source).toStartWith(
            "https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/",
          )
          expect(citation.heading).toMatch(example.section)
          if (example.week) expect(citation.week).toBe(example.week)
        }
        const evidence = turn.citations
          .map((c: { excerpt: string }) => c.excerpt)
          .join("\n\n")
        expect(turn.reply).toBe(evidence)
        for (const fact of example.facts!) {
          expect(evidence).toMatch(fact)
        }
      })
    }
  })
}
