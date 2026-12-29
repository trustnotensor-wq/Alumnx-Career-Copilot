import { containsPrivateContact, personalDetails } from "@/server/jobs/contact"
import { mentionsSalary } from "@/server/jobs/query"
import { explicitIntent } from "@/server/agent/intent"
import type { SearchResult } from "@/server/jobs/search"
import type { KnowledgeAnswer } from "@/server/knowledge"
export { developmentAdapter } from "@/server/agent/development"
import { z } from "zod"

type Turn = {
  text: string
  recent: string[]
  cards?: string[]
  selectedId?: string
  awaitingRole?: boolean
}
type Invoke = (
  stage: "intake" | "answering",
  context: string,
) => Promise<unknown>
type Result = { reply: string; cards?: string[] } & Partial<KnowledgeAnswer> &
  Partial<Pick<SearchResult, "jobSearch" | "jobs">>
export type Tools = {
  program: (question: string) => Promise<Result>
  explain: (card: string) => Promise<Result>
  refine: (filter: string, cards: string[]) => Promise<Result>
  search: (query: string) => Promise<Result>
}

export const developmentTools: Tools = {
  program: async () => ({
    reply: "Development reply · Program retrieval isn’t connected yet.",
  }),
  explain: async () => ({
    reply: "Development reply · Job evidence isn’t connected yet.",
  }),
  refine: async () => ({
    reply: "Development reply · Shortlist filtering isn’t connected yet.",
  }),
  search: async () => ({
    reply: "Development reply · Live job search isn’t connected yet.",
  }),
}

const clarify = (question: string) => ({
  intent: "clarify",
  evidence: [] as string[],
  cards: [] as string[],
  reply: question,
  clarification: question,
})

const order = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
]
export const selectedCard = (
  text: string,
  cards: string[],
  selectedId?: string,
) => {
  const words = text
    .toLowerCase()
    .split(/\W+/)
    .map((word) =>
      /^\d+(st|nd|rd|th)$/.test(word)
        ? (order[parseInt(word, 10) - 1] ?? "invalid")
        : word,
    )
  if (words.includes("invalid")) return
  const positions = order.filter((word) => words.includes(word))
  if (positions.length === 1) return cards[order.indexOf(positions[0])]
  if (
    !positions.length &&
    (selectedId || cards.length === 1) &&
    /\b(this|that|it)\b/i.test(text)
  )
    return selectedId ? cards.find((id) => id === selectedId) : cards[0]
}

const decision = z.strictObject({
  tool: z.enum(["program", "search", "explain", "refine", "clarify"]),
})

// Mask the whole disclosure before truncating. Names and addresses can
// continue across commas and line breaks. Keep other turns independently.
export const redact = (value: string) => {
  if (
    personalDetails(value.normalize("NFKC").replace(/[ \t]+/g, " ")) ||
    ((mentionsSalary(value) || /\bsalaries\b/i.test(value)) &&
      /\d/.test(value))
  )
    return "[private]"
  const masked = value.replace(
    /https?:\/\/\S+|\S+@\S+|\+?\d[\d ().-]{7,}\d/gi,
    "[private]",
  )
  return containsPrivateContact(masked) ? "[private]" : masked
}

const intake = async ({ text, recent, cards }: Turn, invoke: Invoke) => {
  const context = JSON.stringify({
    hasShortlist: !!cards?.length,
    text: redact(text).slice(0, 1000),
    recent: recent.slice(-3).map((message) => redact(message).slice(0, 240)),
  })
  const raw = await invoke("intake", context).catch(() => null)
  return decision.safeParse(raw).data?.tool ?? "clarify"
}

export const routeTurn = async (
  { text, recent, cards = [], selectedId, awaitingRole }: Turn,
  invoke: Invoke,
  tools = developmentTools,
) => {
  const intent =
    explicitIntent(text, recent.at(-1) ?? "", cards.length > 0, awaitingRole) ??
    (await intake({ text, recent, cards }, invoke))
  if (intent === "clarify")
    return clarify(
      "Are you asking about an Alumnx program or looking for jobs?",
    )
  let result: Result
  if (intent === "explain") {
    const card = selectedCard(text, cards, selectedId)
    if (!card) return clarify("Which role would you like me to explain?")
    result = await tools.explain(card)
  } else if (intent === "refine") {
    if (!cards.length)
      return clarify("Which role should I search for with that filter?")
    result = await tools.refine(text, cards)
  } else {
    result = await tools[intent](text)
  }
  return { intent, evidence: [], cards: [], clarification: null, ...result }
}
