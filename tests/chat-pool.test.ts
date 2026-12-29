
import { expect, test } from "bun:test"
import { once } from "node:events"
import { createChatPool } from "@/server/pool"

test("hosted chat recovers after PostgreSQL disconnects an idle client", async () => {
  const connection = process.env.TEST_DATABASE_URL
  if (!connection || !new URL(connection).pathname.endsWith("_test"))
    throw Error("Use a dedicated test database")
  const db = createChatPool({ DATABASE_URL: connection, VERCEL: "1" })
  try {
    expect(db.options.max).toBe(8)
    expect(db.options.connectionTimeoutMillis).toBe(500)
    expect(db.options.idleTimeoutMillis).toBe(5000)
    expect(db.listenerCount("release")).toBe(1)
    expect(db.listenerCount("error")).toBe(1)
    const client = await db.connect()
    const before = await client.query("SELECT pg_backend_pid() AS id")
    const disconnected = once(db, "error", { signal: AbortSignal.timeout(2500) })
    await client.query("SET idle_session_timeout = '180ms'")
    client.release()
    await disconnected
    const fresh = await db.query("SELECT pg_backend_pid() AS id")
    expect(fresh.rows[0].id).not.toBe(before.rows[0].id)
    expect(db.listenerCount("error")).toBe(1)
  } finally {
    await db.end()
  }
})
