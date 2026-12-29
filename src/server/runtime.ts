import { Pool } from "pg"
import { developmentAdapter } from "@/server/agent"
import { createGateway, type Adapter } from "@/server/model"
import { geminiConfig } from "@/server/model/gemini"
import { startSentiment, withSimulatedSentiment } from "@/server/sentiment"

const initialize = () => {
  const config = geminiConfig(process.env)
  if (config.source === "unavailable") return null
  const adapter: Adapter =
    config.source === "measured"
      ? config.adapter
      : withSimulatedSentiment(developmentAdapter)
  return {
    adapter,
    gateway: createGateway(
      adapter,
      config.source === "measured" ? config.budget : {},
      pool,
    ),
  }
}

// Instrumentation and App Router may load separate module graphs. Share the
// same pool, admission counters, model budget and poller within this process.
// Change model configuration on a clean process restart, never mid-attempt.
const runtimeState = globalThis as typeof globalThis & {
  chatPool?: Pool
  careerModel?: ReturnType<typeof initialize>
  stopSentiment?: () => void
}

export const pool = (runtimeState.chatPool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 8,
  connectionTimeoutMillis: 500,
}))

if (runtimeState.careerModel === undefined)
  runtimeState.careerModel = initialize()
export const model = runtimeState.careerModel
export const modelSource = model?.adapter.source ?? "unavailable"

export const ensureWorker = () => {
  if (process.env.DATABASE_URL && model)
    runtimeState.stopSentiment ??= startSentiment(pool, model.gateway)
}
