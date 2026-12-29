import { developmentAdapter } from "@/server/agent"
import { createCoordinator } from "@/server/threads/turns"
import { createJobsClient } from "@/server/jobs/mcp"
import { Pool } from "pg"
import { createThreadsApi } from "@/server/threads/api"

const runtimeState = globalThis as typeof globalThis & { chatPool?: Pool }
const pool = (runtimeState.chatPool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 8,
  connectionTimeoutMillis: 500,
}))
const coordinate = createCoordinator(
  developmentAdapter,
  undefined,
  createJobsClient(),
)
const handle = createThreadsApi(pool, coordinate)
export { handle as GET, handle as POST, handle as DELETE }
