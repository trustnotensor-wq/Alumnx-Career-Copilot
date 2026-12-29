import { compareSchedule } from "@/server/knowledge/timetable"
import { redact } from "@/server/agent"
import type { KnowledgeAnswer } from "@/server/knowledge"

// The provider can choose source spans, never write new facts or links.
// Keep a complete table row and header together, even for a short question.
export const selectEvidence = async (
  answer: KnowledgeAnswer,
  question: string,
  invoke: (stage: "answering", context: string) => Promise<unknown>,
): Promise<KnowledgeAnswer> => {
  if (answer.knowledgeStatus !== "found" || !answer.citations.length)
    return answer
  if (
    compareSchedule(
      question,
      answer.citations.map((c) => c.excerpt),
    )
  )
    return answer
  const sections = answer.citations.flatMap(({ id, excerpt }) => {
    // Never let a short quotation detach a benefit from a condition,
    // exclusion or disclaimer in the same paragraph.
    const spans =
      /[|\n]|\b(?:not|no|never|unless|except|only|subject to|guarantee\w*|eligible|if|however|but|cannot|\w+n['’]t)\b/i.test(
        excerpt,
      )
        ? [excerpt]
        : excerpt.split(/(?<=[.!?])\s+(?=[A-Z])/)
    return spans.map((value, i) => ({ id: id + ":" + i, excerpt: value }))
  })
  // Validation below requires a span from every source. With just one
  // span per source no choice can affect the reply.
  if (sections.length === answer.citations.length) return answer
  const context = JSON.stringify({
    question: redact(question).slice(0, 1000),
    sections,
  })
  if (Buffer.byteLength(context) > 16384) return answer
  const choice = await invoke("answering", context).catch(() => null)
  if (
    !Array.isArray(choice) ||
    !choice.length ||
    choice.length > sections.length
  )
    return answer
  const selected = sections.filter((section) => choice.includes(section.id))
  if (
    selected.length !== choice.length ||
    !answer.evidence.every((id) =>
      selected.some((section) => section.id.startsWith(id + ":")),
    )
  )
    return answer
  return {
    ...answer,
    reply: answer.citations
      .map(({ id }) =>
        selected
          .filter((section) => section.id.startsWith(id + ":"))
          .map((section) => section.excerpt)
          .join(" "),
      )
      .join("\n\n"),
  }
}
