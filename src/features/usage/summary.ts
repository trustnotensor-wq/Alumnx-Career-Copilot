import type { Attempt } from "@/server/model"

const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 12 })

const tokens = (count: number | null) =>
  count === null ? "Unknown" : decimal.format(count)

const totals = (attempts: Attempt[]) => {
  let input = 0
  let output = 0
  let cost = 0
  let unknown = 0
  let missingTokens = 0
  for (const attempt of attempts) {
    if (attempt.inputTokens === null || attempt.outputTokens === null)
      missingTokens++
    // The gateway prices cached prompt tokens separately from ordinary input.
    input += (attempt.inputTokens ?? 0) + (attempt.categories?.cached ?? 0)
    output += attempt.outputTokens ?? 0
    if (attempt.cost === null) unknown++
    else cost += attempt.cost
  }
  const { currency } = attempts[0]
  const amount =
    currency + " " + (currency === "USD" ? "$" : "") + decimal.format(cost)
  const missing =
    unknown + (unknown === 1 ? " attempt unknown" : " attempts unknown")
  const known = attempts.length > unknown
  return {
    total: unknown ? (known ? amount + " known, " : "") + missing : amount,
    tokens:
      attempts.length > missingTokens
        ? tokens(input) +
          " input · " +
          tokens(output) +
          " output tokens" +
          (missingTokens ? " known" : "")
        : "Token usage unknown",
  }
}

export const summarizeUsage = (attempts: Attempt[]) => {
  const unique = new Map(attempts.map((attempt) => [attempt.id, attempt]))
  const groups = Map.groupBy(unique.values(), (attempt) =>
    [attempt.source, attempt.currency].join("/"),
  )
  return Array.from(groups, ([key, items]) => ({
    key,
    label: items[0].source === "simulated" ? "Simulated" : "Measured",
    ...totals(items),
    stages: Array.from(
      Map.groupBy(items, (item) => item.stage),
      ([stage, rows]) => ({
        stage,
        ...totals(rows),
      }),
    ),
    attempts: items.map((item) => ({ ...item, ...totals([item]) })),
  }))
}
