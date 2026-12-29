import { readJson } from "@/server/threads/json"
import { withUpload } from "@/server/profile/upload"
import { createHash, randomBytes } from "node:crypto"
import type { Pool } from "pg"
import {
  developmentReply,
  history,
  submission,
  submit,
  transaction,
} from "@/server/threads/turns"
import { z } from "zod"

const hash = (token: string) => createHash("sha256").update(token).digest("hex")
const json = (data: unknown, status = 200, headers = {}) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  })
const missing = () => json({ error: "Conversation unavailable" }, 404)

// Leave headroom below Vercel's default 4.5 MB request ceiling.
const uploadLimit = () => ({
  "X-Resume-Max-Bytes": String(
    (process.env.VERCEL === "1" ? 4 : 5) * 1024 * 1024,
  ),
})

const historyResponse = (data: unknown) => {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "private, no-store",
  }
  const text = JSON.stringify(data)
  const chunkSize = 64 * 1024
  if (text.length <= chunkSize) return new Response(text, { headers })

  // Stream long histories without allocating a second full UTF-8 copy.
  const encoder = new TextEncoder()
  let offset = 0
  return new Response(
    new ReadableStream<Uint8Array>({
      pull: (controller) => {
        const bytes = new Uint8Array(chunkSize)
        const { read, written } = encoder.encodeInto(text.slice(offset), bytes)
        offset += read
        controller.enqueue(bytes.subarray(0, written))
        if (offset === text.length) controller.close()
      },
    }),
    { headers },
  )
}

export const createThreadsApi =
  (db: Pool, coordinate = developmentReply, leaseMs?: number) =>
  async (request: Request): Promise<Response> => {
    const started = Date.now()
    const { method } = request
    const url = new URL(request.url)
    const path = url.pathname.slice("/api/threads".length)
    const origin = request.headers.get("origin")
    if (
      request.headers.get("sec-fetch-site") === "cross-site" ||
      (origin &&
        origin !==
          url.protocol + "//" + (request.headers.get("host") ?? url.host))
    )
      return json({ error: "Invalid origin" }, 403)
    try {
      const token = request.headers
        .get("cookie")
        ?.match(/(?:^|;\s*)career_guest=([\w-]{43})(?:;|$)/)?.[1]
      const owner =
        token &&
        (
          await db.query(
            "SELECT id FROM guest_sessions WHERE token_hash=$1 AND expires_at>now()",
            [hash(token)],
          )
        ).rows[0]?.id
      if (!owner) {
        if (path || method !== "GET")
          return json({ error: "Session expired. Reload to start again." }, 401)
        const secret = randomBytes(32).toString("base64url")
        await db.query(
          "INSERT INTO guest_sessions(token_hash, expires_at) VALUES($1,now()+interval '30 days')",
          [hash(secret)],
        )
        const secure =
          process.env.NODE_ENV === "production" || url.protocol === "https:"
        return json({ threads: [] }, 200, {
          ...uploadLimit(),
          "Set-Cookie": `career_guest=${secret}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure ? "; Secure" : ""}`,
        })
      }
      if (!path && method === "GET") {
        const list = await db.query(
          'SELECT id,title,updated_at AS "updatedAt" FROM threads WHERE owner_id=$1 ORDER BY updated_at DESC,id DESC',
          [owner],
        )
        return json({ threads: list.rows }, 200, uploadLimit())
      }
      if ((!path || path === "/current") && method === "POST")
        return await transaction(db, async (client) => {
          // Serialize opens and creations for this guest across instances.
          await client.query("SET LOCAL statement_timeout = '500ms'")
          const session = await client.query(
            "SELECT id FROM guest_sessions WHERE id=$1 AND expires_at>now() FOR UPDATE",
            [owner],
          )
          if (!session.rowCount)
            return json({ error: "Session expired. Reload to start again." }, 401)
          if (path === "/current") {
            const latest = await client.query(
              'SELECT id,title,updated_at AS "updatedAt" FROM threads WHERE owner_id=$1 ORDER BY updated_at DESC,id DESC LIMIT 1',
              [owner],
            )
            if (latest.rowCount) return json(latest.rows[0])
          }
          // owner_history indexes recent activity, including new empty chats.
          const created = await client.query(
            `INSERT INTO threads(owner_id)
             SELECT $1::uuid WHERE NOT $2::boolean OR NOT EXISTS (
               SELECT 1 FROM threads WHERE owner_id=$1
               AND updated_at>now()-interval '1 minute' OFFSET 5
             ) RETURNING id,title,updated_at AS "updatedAt"`,
            [owner, process.env.NODE_ENV === "production" || process.env.VERCEL === "1"],
          )
          if (!created.rowCount)
            return json({ error: "Too many recent chats. Try again in a minute." }, 429, {
              "Retry-After": "60",
            })
          const thread = created.rows[0]
          return json(path ? thread : { id: thread.id }, 201)
        })
      const [, id, action, ...rest] = path.split("/")
      if (!z.uuid().safeParse(id).success || rest.length) return missing()
      if (action === "feedback" && method === "POST") {
        const body = await readJson(request, 2048)
        if (!body.ok) return json({ error: "Invalid feedback" }, body.status)
        const vote = z.strictObject({
          turnId: z.uuid(),
          rating: z.enum(["happy", "neutral", "unhappy"]),
        }).safeParse(body.value)
        if (!vote.success) return json({ error: "Invalid feedback" }, 400)
        const saved = await db.query(
          `INSERT INTO feedback(turn_id, rating)
           SELECT t.id, $4 FROM turns t JOIN threads h ON h.id=t.thread_id
           WHERE h.owner_id=$1 AND h.id=$2 AND t.id=$3 AND t.status='completed'
           ON CONFLICT (turn_id) DO UPDATE SET rating=excluded.rating, updated_at=clock_timestamp()
           RETURNING rating`,
          [owner, id, vote.data.turnId, vote.data.rating],
        )
        return saved.rowCount ? json(saved.rows[0]) : missing()
      }
      if (action === "turns" && method === "POST") {
        const dispatch = async (input: Parameters<typeof submit>[3]) => {
          const timeout = (leaseMs ?? (input.attachment ? 25000 : 12000)) - (Date.now() - started)
          if (timeout <= 0)
            return json({ error: "Request expired. Try again." }, 408)
          const { data, status } = await submit(
            db,
            owner,
            id,
            input,
            coordinate,
            timeout,
          )
          return json(
            data,
            status,
            status === 429 ? { "Retry-After": "1" } : {},
          )
        }
        if (
          request.headers.has("x-resume-type") ||
          request.headers.has("x-resume-consent") ||
          /^(application\/(?:octet-stream|pdf|msword|vnd\.)|multipart\/)/i.test(
            request.headers.get("content-type") ?? "",
          )
        )
          return await withUpload(request, (requestId, attachment) =>
            dispatch({ requestId, text: "Résumé upload", attachment }),
          )
        const body = await readJson(request)
        if (!body.ok) return json({ error: "Invalid message or request ID" }, body.status)
        const input = submission.safeParse(body.value)
        if (!input.success)
          return json({ error: "Invalid message or request ID" }, 400)
        return await dispatch(input.data)
      }
      if (action) return missing()
      if (method === "DELETE") {
        const deleted = await db.query(
          "DELETE FROM threads WHERE id=$1 AND owner_id=$2",
          [id, owner],
        )
        return deleted.rowCount
          ? new Response(null, { status: 204 })
          : missing()
      }
      if (method === "GET") {
        const result = await history(db, owner, id)
        return result ? historyResponse(result) : missing()
      }
      return missing()
    } catch {
      return json({ error: "Chat unavailable. Try again shortly." }, 503, {
        "Retry-After": "1",
      })
    }
  }
