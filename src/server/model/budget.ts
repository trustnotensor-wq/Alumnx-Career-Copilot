// One process owns dispatch. Configure with the provider's actual limits before live use.
const defaults = {
  requestsPerMinute: 38,
  requestsPerDay: 11250,
  tokensPerMinute: 500000,
  spendPerDay: 100,
}

export type Budget = Partial<typeof defaults>

export const createBudget = (options: Budget) => {
  const limits = { ...defaults, ...options }
  const day = new Set<{ at: number; tokens: number; cost: number }>()
  let spent = 0
  const minute: { at: number; tokens: number; cost: number }[] = []

  return (tokens: number, cost: number, background = false) => {
    // Leave the final fifth of every rolling window to interactive turns.
    const share = background ? 0.8 : 1
    const now = Date.now()
    for (const entry of day) {
      if (entry.at > now - 86_400_000) break
      spent -= entry.cost
      day.delete(entry)
    }
    while (minute.length && minute[0].at <= now - 60_000) minute.shift()
    if (
      day.size + 1 > limits.requestsPerDay * share ||
      spent + cost > limits.spendPerDay * share ||
      minute.length + 1 > limits.requestsPerMinute * share ||
      minute.reduce((sum, entry) => sum + entry.tokens, tokens) >
        limits.tokensPerMinute * share
    )
      throw Error("Model budget exhausted")

    const entry = { at: now, tokens, cost }
    minute.push(entry)
    day.add(entry)
    spent += cost
    // Retain the full reservation for unknown usage and uncertain dispatch.
    return (actualTokens: number, actualCost: number) => {
      spent += actualCost - entry.cost
      entry.cost = actualCost
      entry.tokens = actualTokens
    }
  }
}
