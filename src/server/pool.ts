import { attachDatabasePool, metric } from "@vercel/functions"
import { Pool } from "pg"

export const createChatPool = (env: Record<string, string | undefined>) => {
  const hosted = env.VERCEL === "1"
  const db = new Pool({
    connectionString: env.DATABASE_URL,
    max: 8,
    connectionTimeoutMillis: 500,
    ...(hosted && { idleTimeoutMillis: 5000 }),
  })
  // pg discards the failed idle client. Leave the pool open for the next
  // request and keep driver errors (including connection details) private.
  db.on("error", () => metric("copilot.db_idle_error", 1))
  if (hosted) attachDatabasePool(db)
  return db
}
