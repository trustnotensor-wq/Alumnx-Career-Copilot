import { createIntegration } from "@/server/integration/api"
import { createJobsClient } from "@/server/jobs/mcp"
import { ensureWorker, model, pool } from "@/server/runtime"
import { createCoordinator } from "@/server/threads/turns"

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
  if (!handle)
    return Response.json(
      { error: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    )
  ensureWorker()
  return handle(request)
}

export { dispatch as POST, dispatch as PUT, dispatch as DELETE }
