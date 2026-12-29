import { containsPrivateContact } from "@/server/jobs/contact"
import { mentionsSalary } from "@/server/jobs/query"
import { lessonFollowUp, roleDefinition } from "@/server/knowledge/contextual"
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

const direct = (text: string, hasShortlist: boolean, previous: string) => {
  if (/\bpost[_ ](?:a )?job\b/i.test(text)) return "clarify"
  const jobs = /\b(jobs?|roles?|openings?|vacancies|positions?)\b/i.test(text)
  const searching = /\b(find|search|refresh|looking for)\b/i.test(text)
  const filter =
    /\b(only|filter|refine|included?|exclude|remove|instead)\b/i.test(text)
  // Questions about placement or a course benefit are not permission to
  // send a new job query, even if they mention "finding a job".
  if (
    /\b(?:job placement|placement support|placement guarantee|job guarantee)\b/i.test(
      text,
    ) ||
    (/\b(?:course|accelerator|alumnx|program|cohort)\b/i.test(text) &&
      /\b(?:help|helps|guarantee\w*|assist\w*)\b/i.test(text) &&
      /\b(?:find|get|land|placed|placements?)\b/i.test(text))
  )
    return "program"
  if (jobs && searching) return "search"
  if (roleDefinition(text)) return "program"
  if (
    !jobs &&
    !searching &&
    /\b(?:rag|mcp|embeddings?|fine[- ]?tuning|langchain|langgraph)\b/i.test(
      text,
    ) &&
    /\b(?:compar\w*|contrast|versus|vs|differ\w*|mix\w* up|confus\w*|distinguish)\b/i.test(
      text,
    ) &&
    !/\b(?:listing|candidate|resume|résumé|cv|first|second|third|this one|that one)\b/i.test(
      text,
    )
  )
    return "program"
  // A question about a career path is different from an instruction to
  // look up listings. Keep bare role titles and filter commands actionable.
  const question =
    /\b(?:where|which|who|why|how|what|when|can|could|will|do|does|is|should|would|are)\b/i.test(
      text,
    )
  const guidance =
    /\b(?:career|roadmap|advise|advice|suggest\w*|recommend\w*|target\w*|bec[oa]m\w*|portfolio|interviews?|open[- ]source)\b/i.test(
      text,
    )
  const activeProgram =
    /\b(?:alumnx|accelerator|program|course|mentorship|talent hunt|workshop|curriculum)\b/i.test(
      previous,
    )
  if (
    question &&
    !searching &&
    !/\b(?:this|that|these|those|first|second|third) (?:one|role|job|listing)s?\b/i.test(
      text,
    )
  ) {
    if (
      guidance &&
      /\b(?:fde|alumnx|graduates?|student|engineer|portfolio|career)\b/i.test(
        text,
      ) &&
      !/\b(?:openings?|vacancies|jobs|roles|hiring)\b/i.test(text)
    )
      return "program"
    if (
      activeProgram &&
      !hasShortlist &&
      !jobs &&
      !filter &&
      !/\b(?:resume|résumé|cv|salary|hiring|openings?|remote|office|hybrid|developer jobs|employer)\b/i.test(
        text,
      ) &&
      /\b(?:hours?|times?|debug\w*|help|sessions?|support|channels?|mentors?|mentoring|projects?|study|equipment|schedule|repository|repo|github|participat\w*|eligib\w*|registration|submit\w*|apply|fees?|cost|prices?|tuition|placements?|videos?)\b/i.test(
        text,
      )
    )
      return "program"
  }
  if (!hasShortlist && lessonFollowUp(text, previous)) return "program"
  if (
    /\b(?:vijender|pochampally|founder|alumnus|alumni|learner|graduate|student)\b/i.test(
      text,
    ) &&
    /\b(?:when|where|did|was|before|previous|who|got|landed|became)\b/i.test(
      text,
    )
  )
    return "program"
  if (
    !jobs &&
    /\b(?:problem statement|demo day|project sessions?|ta hours|weekly assessments?|hackathon|registrations?|participant guide)\b/i.test(
      text,
    )
  )
    return "program"
  if (!jobs && !searching) {
    if (
      /\b(?:teaches|syllabus|lectures?|instructor|langgraph|rag|mcp|langchain|office hours|teaching assistants?)\b/i.test(
        text,
      ) &&
      /^(?:(?:can|could|would) you |please )?(?:explain|what|who|where|how|when|which|does|is|can|describe)\b/i.test(
        text.trim(),
      ) &&
      !/\b(?:job|listing|role|candidate|this one|that one|resume|résumé|cv)\b/i.test(
        text,
      )
    )
      return "program"
    if (
      /\b(?:accelerator|program|cohort|plan|mentorship|standard|placement support|curriculum|classes|project|week \d+|mba|talent hunt|alumnx|workshops?)\b/i.test(
        previous,
      ) &&
      /^(?:and )?(?:(?:does|do|can|is|are|would|will|did|has|have) (?:that|it|this|those|they|these|i also|we also)\b|(?:what|which|who|how|where|when|do|does)\b.*\b(?:they|that|him|its|this|recordings?|participants?|weeks?|classes|plans?|lessons?|curriculum|course)\b)/i.test(
        text.trim(),
      ) &&
      !/\b(?:openings?|remote|hybrid|salary|vacancies|looking for|(?:that|this) one|listing|employer|shortlist|company hiring)\b/i.test(
        text,
      )
    )
      return "program"
  }
  if (
    !jobs &&
    /\balumnx\b/i.test(text) &&
    /\b(?:what|how|when|who|why|where|which|does|can|tell me)\b/i.test(text) &&
    !/\b(?:this|that) (?:one|job|role)\b/i.test(text)
  )
    return "program"
  if (
    jobs &&
    /\b(?:study|studying|learn|learning|attend|classes)\b/i.test(text) &&
    /\b(?:alongside|balance|while|full[- ]time|part[- ]time)\b/i.test(text)
  )
    return "program"
  if (jobs && filter) return hasShortlist ? "refine" : "search"
  if (jobs && /\bexplain\b/i.test(text)) return "explain"
  if (
    !jobs &&
    ((/\b(?:cover(?:s|ed|ing)?|teach(?:es|ing)?|learn)\b/i.test(text) &&
      /\b(?:do|does|when|where|is|are|can|will|what|which)\b/i.test(text)) ||
      /\bstandard (?:plan|track|package|tier)\b/i.test(text) ||
      (/\bstandard\b/i.test(text) &&
        /\b(?:how much|pay|price|costs?)\b/i.test(text)))
  )
    return "program"
  if (
    /\b(programs?|courses?|curriculum|tuition|syllabus|cohort|accelerator|mentorship|alumni|alumnus|what did .{1,80} say|success stor(?:y|ies)|(?:job|role) did|founder|ceo|placement support|lessons?|teach|taught|which week|what week|week [1-6]|talent hunt|orchard agent|capstone|workshops?|corporate training|guarantees?|guaranteed)\b/i.test(
      text,
    )
  )
    return "program"
  if (
    /\b(why (this|that|the)|explain|(?:this|that) one|(?:\d+(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) (?:one|job|role))\b/i.test(
      text,
    )
  )
    return "explain"
  if (
    searching ||
    /^(?:[\w.+#-]+ ){0,4}(?:developer|engineer|analyst|designer|manager|scientist|architect|intern)s?(?: in [\p{L} -]{2,48})?[.!]?$/iu.test(
      text.trim(),
    )
  )
    return "search"
  if (filter) return "refine"
  if (jobs) return "search"
  if (
    /\b(alumnx|langgraph|mcp|model context protocol|vijender|fees?|pricing|batch|eligibility|refunds?|contact)\b/i.test(
      text,
    )
  )
    return "program"
}

const decision = z.strictObject({
  tool: z.enum(["program", "search", "explain", "refine", "clarify"]),
})

// Mask the whole disclosure before truncating. Names and addresses can
// continue across commas and line breaks. Keep other turns independently.
const personalDetails = (text: string) =>
  /\b(?:my (?:home |postal |mailing )?address|(?:living|live|reside|staying) at|date of birth|dob|born on|aadhaar|passport (?:number|no|id)|pan (?:number|card)|(?:student|employee|staff|candidate|customer|registration|enrollment|roll) (?:id|number|no)|my id)\b/iu.test(
    text,
  ) ||
  /\b\d{1,4}[a-z]?(?:[ -][\p{L}.-]+){1,4} (?:road|rd|street|st|avenue|ave|lane|blvd|boulevard|drive|nagar|block)\b/iu.test(
    text,
  ) ||
  /(?:^|[,.!]\s*)(?:hi|hello|hey)?[,\s]*\p{Lu}[\p{L}'’-]+(?: +\p{Lu}[\p{L}'’-]+){0,3} +here\b/u.test(
    text,
  ) ||
  /\b(?:this is|i(?: am|['’]m)|myself)\s+(?!(?:an?|the|about|for|in|interested|looking|seeking|working|based|from|currently|not|new|ready|trying|considering|learning|available|open|still|wondering|confused|why)\b)[\p{L}'’-]+(?: [\p{L}'’-]+){0,2}(?=[,.!?;:\n]| (?:from|and|at|here|speaking)\b|$)/iu.test(
    text,
  )

export const redact = (value: string) => {
  if (
    personalDetails(value.normalize("NFKC").replace(/[ \t]+/g, " ")) ||
    ((mentionsSalary(value) || /\bsalaries\b/i.test(value)) &&
      /\d/.test(value)) ||
    /\b(?:my name(?: is|['’]s)|call me|name\s*:)\s*\p{L}/iu.test(value) ||
    /\b[Ii](?: am|['’]m) (?![Aa]n?\b)\p{Lu}[\p{L}'’.-]+(?:\s+\p{Lu}[\p{L}'’.-]+)?/u.test(
      value,
    )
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
    direct(text, cards.length > 0, recent.at(-1) ?? "") ??
    (/\b(?:alumnx|talent hunt|accelerator|mentorship|teach(?:es)?|taught|instructors?|founder|mentors?|curriculum|lessons?|which week|what week)\b/i.test(
      recent.at(-1) ?? "",
    ) &&
    !/\b(?:job|jobs|openings?|roles?|search|vacancies|hiring)\b/i.test(
      recent.at(-1) ?? "",
    ) &&
    /^(?:and\s+)?(?:(?:what|how) about |(?:what|which|how|when|where|who)\b.*\b(?:it|that|these|they|those|this|he|she|his|her|their)\b)/i.test(
      text.trim(),
    ) &&
    !awaitingRole &&
    !cards.length
      ? "program"
      : undefined) ??
    (awaitingRole && /^[\w.+#-]+(?: [\w.+#-]+){0,3}$/.test(text.trim())
      ? "search"
      : await intake({ text, recent, cards }, invoke))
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
