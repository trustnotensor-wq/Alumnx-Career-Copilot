import type { Pool } from "pg"
import { createBudget, type Budget } from "@/server/model/budget"

export type Stage = "intake" | "extraction" | "answering" | "sentiment"

export const developmentPrice = {
  currency: "USD",
  version: "fictional-v1",
  input: 1,
  output: 4,
}

// Adapter supplies disjoint token counts only, never provider totals/subtotals.
type Categories = { categories?: Record<string, number> }
type Usage = Categories & { inputTokens: number; outputTokens: number }
const validCount = (n: number) => Number.isSafeInteger(n) && n >= 0
const validUsage = (u: Usage) =>
  [u.inputTokens, u.outputTokens, ...Object.values(u.categories ?? {})].every(
    validCount,
  )
type Response = {
  value?: unknown
  usage?: Usage
  failure?: "safe-transient" | "ambiguous" | "permanent"
  retryAfterMs?: number
}

export type Adapter = {
  model: string
  source: "simulated" | "measured"
  price: typeof developmentPrice & Categories
  generate: (request: {
    stage: Stage
    context: string
    signal: AbortSignal
    maxInputTokens: number
    maxOutputTokens: number
    attemptId: string
  }) => Promise<Response>
}

export type Attempt = Categories &
  Pick<Adapter, "model" | "source"> & {
    id: string
    turnId: string
    stage: Stage
    attempt: number
    currency: string
    priceVersion: string
    inputTokens: number | null
    outputTokens: number | null
    cost: number | null
    latencyMs: number
    result: "pending" | "success" | "failed" | "timeout"
  }

type Scope = {
  turnId: string
  deadline: number
  record: (attempt: Attempt) => Promise<void>
}

const limits = {
  intake: [16384, 512],
  extraction: [32768, 2048],
  answering: [16384, 1024],
  sentiment: [4096, 64],
} as const

// A timeout ends the caller's wait. Only actual provider settlement frees a slot.
const withinDeadline = (
  deadline: number,
  dispatch: (signal: AbortSignal) => Promise<Response>,
  release: () => void,
) => {
  const controller = new AbortController()
  const { signal } = controller
  const timer = setTimeout(() => controller.abort(), deadline - Date.now())
  const work = dispatch(signal).finally(() => {
    release()
    clearTimeout(timer)
  })
  return Promise.race([
    work,
    new Promise<never>((_, reject) =>
      signal.addEventListener(
        "abort",
        () => reject(Error("Deadline exceeded")),
        { once: true },
      ),
    ),
  ])
}

const pricing = (price: Adapter["price"]) => {
  const rates = [
    price.input,
    price.output,
    ...Object.values(price.categories ?? {}),
  ]
  if (!rates.every((rate) => Number.isFinite(rate) && rate >= 0))
    throw Error("Invalid model price")
  const reconcile = (usage: Usage | undefined) => {
    if (!usage || !validUsage(usage))
      return {
        inputTokens: null,
        outputTokens: null,
        cost: null,
        tokens: undefined,
      }
    const { inputTokens, outputTokens, categories } = usage
    const counts = { inputTokens, outputTokens, categories }
    let total = inputTokens * price.input + outputTokens * price.output
    let tokens = inputTokens + outputTokens
    for (const [key, count] of Object.entries(categories ?? {})) {
      const rate = price.categories?.[key]
      if (typeof rate !== "number")
        return { ...counts, cost: null, tokens: undefined }
      total += count * rate
      tokens += count
    }
    const cost = total / 1_000_000
    return { ...counts, cost, tokens }
  }
  return {
    maxRate: Math.max(...rates),
    inputRate: Math.max(price.input, price.categories?.cached ?? 0),
    reconcile,
  }
}

export const createGateway = (
  adapter: Adapter,
  options: Budget = {},
  pool?: Pool,
) => {
  const reserve = createBudget(
    options,
    adapter.source === "measured" ? pool : undefined,
  )
  const { model, source, price } = adapter
  const { maxRate, inputRate, reconcile } = pricing(price)

  let active = 0
  let sentimentActive = false
  let cooldown = 0
  const invoke = async (
    { turnId, deadline, record }: Scope,
    stage: Stage,
    context: string,
    attempt: number,
  ) => {
    const background = stage === "sentiment"
    const [maxInputTokens, maxOutputTokens] = limits[stage]
    if (
      Date.now() >= deadline ||
      Date.now() < cooldown ||
      active >= 6 ||
      (background && (sentimentActive || active >= 5)) ||
      Buffer.byteLength(context) > maxInputTokens
    )
      throw Error("Model capacity")
    // Bound text by UTF-8 bytes plus room for the stage instructions.
    const inputTokens = Buffer.byteLength(context) + 1400
    const pending: Attempt = {
      id: crypto.randomUUID(),
      turnId,
      stage,
      model,
      source,
      attempt,
      currency: price.currency,
      priceVersion: price.version,
      inputTokens: null,
      outputTokens: null,
      cost: null,
      latencyMs: 0,
      result: "pending",
    }
    active++
    if (background) sentimentActive = true
    return withinDeadline(
      deadline,
      async (signal) => {
        const settle = await reserve(
          inputTokens + maxOutputTokens,
          (inputTokens * inputRate + maxOutputTokens * maxRate) / 1_000_000,
          background,
        )
        try {
          await record(pending)
        } catch (error) {
          // No provider call occurred. Keep the request count, release spend.
          await settle(0, 0)
          throw error
        }
        const start = Date.now()
        if (start >= deadline || signal.aborted || start < cooldown) {
          await record({
            ...pending,
            result: "failed",
            inputTokens: 0,
            outputTokens: 0,
            cost: 0,
          })
          await settle(0, 0)
          throw Error("Dispatch cancelled")
        }
        let response: Response
        try {
          response = await adapter.generate({
            stage,
            context,
            attemptId: pending.id,
            signal,
            maxInputTokens: inputTokens,
            maxOutputTokens,
          })
        } catch {
          response = { failure: "ambiguous" }
        }
        if (response.retryAfterMs)
          cooldown = Math.max(cooldown, Date.now() + response.retryAfterMs)
        const { tokens, ...billed } = reconcile(response.usage)
        const expired = signal.aborted || Date.now() >= deadline
        await record({
          ...pending,
          result: expired ? "timeout" : response.failure ? "failed" : "success",
          latencyMs: Date.now() - start,
          ...billed,
        })
        await settle(
          tokens,
          billed.cost ?? undefined,
          Math.max(0, cooldown - Date.now()),
        )
        if (expired) throw Error("Deadline exceeded")
        return response
      },
      () => {
        active--
        if (background) sentimentActive = false
      },
    )
  }
  const session = (scope: Scope) => {
    const { deadline } = scope

    let foreground = 0
    let sentiment = 0
    let retried = false
    const call = async (stage: Stage, context: string): Promise<unknown> => {
      const background = stage === "sentiment"
      if (background ? sentiment >= 1 : foreground >= 3)
        throw Error("Attempt limit")
      const response = await invoke(
        scope,
        stage,
        context,
        background ? ++sentiment : ++foreground,
      )
      if (!response.failure) return response.value
      if (
        !background &&
        foreground < 3 &&
        !retried &&
        response.failure === "safe-transient"
      ) {
        retried = true
        if (cooldown >= deadline) throw Error("Provider cooldown")
        if (cooldown > Date.now())
          await new Promise((resolve) =>
            setTimeout(resolve, cooldown - Date.now()),
          )
        return call(stage, context)
      }
      throw Error("Model unavailable")
    }
    return call
  }
  return Object.assign(session, { source })
}
