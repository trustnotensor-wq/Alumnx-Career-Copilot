import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { createThreadsApi } from "@/server/threads/api"

// Frozen before the second round of retrieval changes. Empty expected facts mean abstain.
const probes: [string, RegExp[], string?][] = [
  ["Who started Alumnx?", [/Vijender Pochampally/i]],
  [
    "What will I pay for the standard track of the AI FDE Accelerator?",
    [/20,060/],
  ],
  [
    "When does the AI FDE Accelerator begin and how much is the Standard fee?",
    [/18 Jan/i, /20,060/],
  ],
  ["Do you guys cover LangGraph?", [/langgraph/i, /week 2/i]],
  ["Is MCP part of the curriculum?", [/\bMCP\b/i, /week 6/i]],
  [
    "What is the cost of AI FDE Accelerator with placement support?",
    [/25,000/],
  ],
  ["Which city is Alumnx AI Labs based in?", [/Hyderabad/i]],
  ["How do I contact Alumnx by email?", [/support@alumnx\.com/i]],
  ["When does the AI FDE Accelerator wrap up?", [/26 Feb/i]],
  ["Where did the founder study?", [/IIT Guwahati/i]],
  ["What do AI mentorship sessions cost?", [/1,25,000/]],
  ["When is vector embedding covered?", [/week 4/i, /embedding/i]],
  ["What about MCP?", [/week 6/i, /\bMCP\b/i], "Which week covers LangGraph?"],
  [
    "And with placement support?",
    [/25,000/],
    "What is the Standard AI FDE Accelerator fee?",
  ],
  [
    "And the standard one?",
    [/20,060/],
    "How much is the AI FDE Accelerator with placement support?",
  ],
  [
    "And when does it finish?",
    [/26 Feb/i],
    "When does the AI FDE Accelerator start?",
  ],
  ["And LangGraph?", [/week 2/i, /langgraph/i], "When is MCP taught?"],
  [
    "How long is it?",
    [/6[ -]weeks?/i],
    "What does the AI FDE Accelerator cost?",
  ],
  ["Is a full refund guaranteed if I drop out?", []],
  ["Which week teaches pytest?", []],
  ["Who founded Alumnx in 2035?", []],
  ["How much is the 2031 accelerator fee?", []],
  ["What is the founder’s personal salary?", []],
  ["Do you teach pottery?", []],
]
const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Dedicated test database required")
const schema = "eval_" + crypto.randomUUID().replaceAll("-", "")
const pool = new Pool({ connectionString, options: "-c search_path=" + schema })
const api = createThreadsApi(pool)
const base = "http://localhost/api/threads"
await pool.query("CREATE SCHEMA " + schema)
try {
  await migrate(pool)
  let supported = 0,
    abstained = 0
  for (const [question, facts, prior] of probes) {
    const cookie = (await api(new Request(base))).headers
      .get("set-cookie")!
      .split(";")[0]
    const post = async (path: string, body: object) => {
      const response = await api(
        new Request(base + path, {
          method: "POST",
          headers: { cookie, "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      )
      if (!response.ok) throw Error(String(response.status))
      return response.json()
    }
    const thread = await post("/current", {})
    const ask = (text: string) =>
      post("/" + thread.id + "/turns", { text, requestId: crypto.randomUUID() })
    if (prior) await ask(prior)
    const turn = await ask(question)
    const evidence =
      turn.citations?.map((c: { excerpt: string }) => c.excerpt).join("\n") ??
      ""
    const ok =
      turn.status === "completed" &&
      (facts.length
        ? turn.knowledgeStatus === "found" &&
          facts.every((f) => f.test(turn.reply) && f.test(evidence))
        : turn.knowledgeStatus === "missing" && !evidence)
    if (ok) facts.length ? supported++ : abstained++
    console.log(
      ok ? "PASS" : "MISS",
      question,
      turn.knowledgeStatus ?? turn.intent,
    )
  }
  console.log({ supported, of: 18, abstained, unsupported: 6 })
  if (supported < 17 || abstained < 6) process.exitCode = 1
} finally {
  await pool.query("DROP SCHEMA " + schema + " CASCADE")
  await pool.end()
}
