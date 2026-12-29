import { metric } from "@vercel/functions"
import { after } from "next/server"
import { createSchedule, workerMode } from "@/server/sentiment/schedule"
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
  scheduleSentiment?: ReturnType<typeof createSchedule>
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
  if (workerMode(process.env) === "interval" && model)
    runtimeState.stopSentiment ??= startSentiment(pool, model.gateway)
}

export const finishRequest = (
  request: Request,
  response: Response,
  started: number,
) => {
  metric("copilot.request_ms", performance.now() - started, {
    status: Math.floor(response.status / 100) + "xx",
  })
  if (model && workerMode(process.env) === "after") {
    runtimeState.scheduleSentiment ??= createSchedule(pool, model.gateway)
    runtimeState.scheduleSentiment(request, response, after)
  }
  return response
}
