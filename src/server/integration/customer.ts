import { createHash, timingSafeEqual } from "node:crypto"
import type { Pool } from "pg"
import { transaction } from "@/server/threads/turns"

// External customer IDs are opaque random UUIDs assigned by the trusted bridge.
// This namespace cannot match a browser's SHA-256 guest cookie digest.
export const customerHash = (id: string) =>
  "partner:" + createHash("sha256").update(id.toLowerCase()).digest("hex")

export const authenticated = (request: Request, secret: string) => {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(secret)) return false
  const header = Buffer.from(request.headers.get("authorization") ?? "")
  const expected = Buffer.from("Bearer " + secret)
  return header.length === expected.length && timingSafeEqual(header, expected)
}

// The unique token_hash upsert locks this identity across concurrent first
// deliveries. Release it before starting the agent or reading another file.
export const customerThread = (db: Pool, hash: string) =>
  transaction(db, async (client) => {
    await client.query("SET LOCAL statement_timeout = '500ms'")
    const {
      rows: [owner],
    } = await client.query<{ id: string }>(
      `
      INSERT INTO guest_sessions(token_hash,expires_at) VALUES ($1,'infinity')
      ON CONFLICT(token_hash) DO UPDATE SET expires_at=excluded.expires_at
      RETURNING id`,
      [hash],
    )
    const {
      rows: [thread],
    } = await client.query<{ id: string }>(
      "SELECT id FROM threads WHERE owner_id=$1 LIMIT 1",
      [owner.id],
    )
    const id =
      thread?.id ??
      (
        await client.query<{ id: string }>(
          "INSERT INTO threads(owner_id) VALUES ($1) RETURNING id",
          [owner.id],
        )
      ).rows[0].id
    return { owner: owner.id, id }
  })
