import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { createThreadsApi } from "@/server/threads/api"

import { development, heldOut, type Example } from "@tests/fixtures/knowledge"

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
