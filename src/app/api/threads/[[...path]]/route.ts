import { createCoordinator } from "@/server/threads/turns"
import { createJobsClient } from "@/server/jobs/mcp"
import {
  ensureWorker,
  finishRequest,
  model,
  modelSource,
  pool,
} from "@/server/runtime"
import { createThreadsApi } from "@/server/threads/api"

export const maxDuration = 120

const handle =
  model &&
  createThreadsApi(
    pool,
    createCoordinator(
      model.adapter,
      undefined,
      createJobsClient(),
      model.gateway,
    ),
  )

const dispatch = async (request: Request) => {
  const started = performance.now()
  // Also cover an already-running development server after hot reload.
  ensureWorker()
  const response = handle
    ? await handle(request)
    : Response.json(
        { error: "Chat is not configured." },
        {
          status: 503,
          headers: { "Cache-Control": "private, no-store" },
        },
      )
  response.headers.set("X-Career-Mode", modelSource)
  return finishRequest(request, response, started)
}
export { dispatch as GET, dispatch as POST, dispatch as DELETE }
