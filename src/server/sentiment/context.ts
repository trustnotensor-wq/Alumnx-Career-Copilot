import type { Adapter } from "@/server/model"

// Retain tone signals, never names, numbers, URLs, job or résumé text.
const tone = (message: string | null) => {
  if (!message) return "absent"
  if (
    /\b(not (?:happy|helpful|useful|good|relevant)|doesn['’]t help|unhelpful|frustrat\w*|disappoint\w*|wrong|useless|irrelevant|unhappy|terrible|hate)\b|👎|😡/iu.test(
      message,
    )
  )
    return "negative"
  if (
    /\b(thanks?|thank you|helpful|happy|perfect|great|amazing|exactly what|love it)\b|👍|😊/iu.test(
      message,
    )
  )
    return "positive"
  return "unmarked"
}

export const sentimentContext = (turn: {
  text: string
  followup: string | null
  intent: string | null
  clarified: boolean
  unavailable: boolean
}) =>
  JSON.stringify({
    requestTone: tone(turn.text),
    replyKind: turn.unavailable
      ? "unavailable"
      : turn.clarified
        ? "clarification"
        : "answer",
    topic: /^(program|search|refine|explain|profile|learning)$/.test(
      turn.intent ?? "",
    )
      ? turn.intent
      : "other",
    followingTone: tone(turn.followup),
  })

export const withSimulatedSentiment = (adapter: Adapter): Adapter => {
  if (adapter.source !== "simulated")
    throw Error("Expected a development adapter")
  return {
    ...adapter,
    generate: async (request) => {
      if (request.stage !== "sentiment") return adapter.generate(request)
      const { followingTone, requestTone } = JSON.parse(request.context)
      const signal = followingTone === "absent" ? requestTone : followingTone
      return {
        value:
          signal === "negative"
            ? "unhappy"
            : signal === "positive"
              ? "happy"
              : "neutral",
        usage: { inputTokens: 80, outputTokens: 3 },
      }
    },
  }
}
