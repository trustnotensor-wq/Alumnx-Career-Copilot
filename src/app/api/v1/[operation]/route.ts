import { createIntegration } from "@/server/integration/api"
import { createJobsClient } from "@/server/jobs/mcp"
import { ensureWorker, finishRequest, model, pool } from "@/server/runtime"
import { createCoordinator } from "@/server/threads/turns"

export const maxDuration = 120

const handle =
  model &&
  createIntegration(
    pool,
    createCoordinator(
      model.adapter,
      undefined,
      createJobsClient(),
      model.gateway,
    ),
    process.env.COPILOT_API_KEY ?? "",
  )

const dispatch = async (request: Request) => {
  const started = performance.now()
  ensureWorker()
  const response = handle
    ? await handle(request)
    : Response.json(
        { error: "unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      )
  return finishRequest(request, response, started)
}

export { dispatch as POST, dispatch as PUT, dispatch as DELETE }
