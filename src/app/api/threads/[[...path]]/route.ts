import { Pool } from "pg"
import { createThreadsApi } from "@/server/threads/api"

const runtimeState = globalThis as typeof globalThis & { chatPool?: Pool }
const pool = (runtimeState.chatPool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 8,
  connectionTimeoutMillis: 500,
}))
const handle = createThreadsApi(pool)
export { handle as GET, handle as POST, handle as DELETE }
