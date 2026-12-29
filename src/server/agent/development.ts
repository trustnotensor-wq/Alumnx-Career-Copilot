import { developmentPrice, type Adapter } from "@/server/model"

const classify = ({
  text,
  recent,
  hasShortlist,
}: {
  text: string
  recent: string[]
  hasShortlist: boolean
}) => {
  if (
    hasShortlist &&
    /\b(remote|hybrid|on.site|hyderabad|bengaluru|mumbai|pune|delhi|chennai)\b/i.test(
      text,
    )
  )
    return "refine"
  const previous = recent.at(-1) ?? ""
  if (
    /\b(fees?|cost|how long|duration|enroll|eligibility)\b/i.test(text) &&
    /\b(alumnx|programs?|courses?|curriculum)\b/i.test(previous)
  )
    return "program"
  if (/\b(hiring|recruiting|opportunities)\b/i.test(text)) return "search"
  if (
    /\b(remote|hybrid|on.site)\b/i.test(text) &&
    /\b(jobs?|roles?|openings?)\b/i.test(previous)
  )
    return "refine"
  return "clarify"
}

export const developmentAdapter: Adapter = {
  model: "gemini-development-double",
  source: "simulated",
  price: developmentPrice,
  generate: async ({ stage, context }) =>
    stage === "intake"
      ? {
          value: { tool: classify(JSON.parse(context)) },
          usage: { inputTokens: 1400, outputTokens: 210 },
        }
      : { failure: "permanent" },
}
