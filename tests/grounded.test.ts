import { expect, test } from "bun:test"
import { selectEvidence } from "@/server/knowledge/select-evidence"
import type { KnowledgeAnswer } from "@/server/knowledge"

const citations = [
  {
    id: "a",
    excerpt:
      "The program lasts six weeks. Classes start in January. There is a Saturday lab.",
  },
  { id: "b", excerpt: "Program | Fee\nStandard | ₹20,060" },
].map((c) => ({
  ...c,
  reviewed: "2026-12-29",
  source: "official",
  heading: "Program",
  program: null,
  week: null,
  revision: "v1",
}))
const answer: KnowledgeAnswer = {
  reply: citations.map((c) => c.excerpt).join("\n\n"),
  citations,
  knowledgeStatus: "found",
  clarification: null,
  evidence: ["a", "b"],
}

test("a selection can quote a sentence and an entire price row, never generated text", async () => {
  const result = await selectEvidence(
    answer,
    "Duration and fee? test@example.org",
    async (stage, context) => {
      expect(stage).toBe("answering")
      expect(context).not.toContain("example.org")
      return ["a:0", "b:0"]
    },
  )
  expect(result.reply).toBe(
    "The program lasts six weeks.\n\nProgram | Fee\nStandard | ₹20,060",
  )
  expect(result.citations).toEqual(citations)
})
test("invalid, incomplete, excessive and failed selections preserve the verified answer", async () => {
  for (const choice of [
    ["a:0"],
    ["a:0", "invented", "b:0"],
    ["a:0", "a:0", "b:0"],
    {},
    null,
    [],
  ])
    expect(
      await selectEvidence(answer, "Duration and fee?", async () => choice),
    ).toEqual(answer)
  expect(
    await selectEvidence(answer, "Duration?", async () => {
      throw Error()
    }),
  ).toEqual(answer)
})

test("a selector cannot remove a placement disclaimer or its conditions", async () => {
  const excerpt =
    "We do not guarantee a job. You get support with applications."
  const rows = [{ ...citations[0], excerpt }]
  const input: KnowledgeAnswer = {
    ...answer,
    citations: rows,
    evidence: ["a"],
    reply: excerpt,
  }
  const reply = await selectEvidence(
    input,
    "Will I get placement help?",
    async () => ["a:1"],
  )
  expect(reply.reply).toBe(excerpt)
})

test("model stage is skipped when every citation must stay intact", async () => {
  let calls = 0
  const item = citations[1]
  const price: KnowledgeAnswer = {
    ...answer,
    reply: item.excerpt,
    citations: [item],
    evidence: [item.id],
  }
  const actual = await selectEvidence(
    price,
    "How much is Standard?",
    async () => {
      calls++
      return ["b:0"]
    },
  )
  expect(actual).toEqual(price)
  expect(calls).toBe(0)
})
