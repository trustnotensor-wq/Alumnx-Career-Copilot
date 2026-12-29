import type { Pool } from "pg"
import { z } from "zod"
import {
  authenticated,
  customerHash,
  customerThread,
} from "@/server/integration/customer"
import { readJson } from "@/server/threads/json"
import { submission, submit, type Coordinator } from "@/server/threads/turns"
import { withUpload } from "@/server/profile/upload"

const respond = (status: number, data: unknown) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...([202, 429, 503].includes(status) && { "Retry-After": "1" }),
      ...(status === 401 && { "WWW-Authenticate": "Bearer" }),
    },
  })
const error = (status: number, code: string) => respond(status, { error: code })
const vote = z.strictObject({
  turnId: z.uuid(),
  rating: z.enum(["happy", "neutral", "unhappy"]),
})
const receipt = z.object({
  id: z.uuid(),
  status: z.enum(["completed", "pending", "expired", "failed"]),
  reply: z.string().nullable(),
  jobs: z.array(z.object({ title: z.string(), url: z.string() })).default([]),
  citations: z
    .array(
      z.object({ id: z.string(), source: z.string(), revision: z.string() }),
    )
    .default([]),
  profile: z
    .object({ experienceMonths: z.number().nullable().optional() })
    .optional(),
})

export const createIntegration =
  (db: Pool, coordinate: Coordinator, secret: string) =>
  async (request: Request) => {
    const start = Date.now()
    if (!authenticated(request, secret)) return error(401, "unauthorized")
    const customer = z.uuidv4().safeParse(request.headers.get("x-customer-id"))
    if (!customer.success) return error(400, "invalid_customer_id")
    const hash = customerHash(customer.data)
    const path = new URL(request.url).pathname
    const operation = request.method + " " + path
    try {
      if (operation === "DELETE /api/v1/conversation") {
        const id = z.uuid().safeParse(request.headers.get("x-conversation-id"))
        if (!id.success) return error(400, "invalid_conversation_id")
        await db.query(
          `DELETE FROM guest_sessions g USING threads t
          WHERE g.token_hash=$1 AND t.owner_id=g.id AND t.id=$2`,
          [hash, id.data],
        )
        return new Response(null, {
          status: 204,
          headers: { "Cache-Control": "no-store" },
        })
      }
      const dispatch = async (input: Parameters<typeof submit>[3]) => {
        const { owner, id } = await customerThread(db, hash)
        const remaining =
          (input.attachment ? 25000 : 12000) - (Date.now() - start)
        if (remaining <= 0) return error(408, "request_timeout")
        const result = await submit(db, owner, id, input, coordinate, remaining)
        if (result.status !== 200)
          return error(
            result.status,
            result.status === 429
              ? "busy"
              : result.status === 409
                ? "conflict_or_expired"
                : "unavailable",
          )
        const turn = receipt.parse(result.data)
        if (turn.status === "pending")
          return respond(202, {
            status: "pending",
            turnId: turn.id,
            conversationId: id,
          })
        if (turn.status !== "completed")
          return error(turn.status === "expired" ? 409 : 502, turn.status)
        return respond(200, {
          status: "completed",
          turnId: turn.id,
          conversationId: id,
          reply: turn.profile
            ? "I’ve read your résumé. What role should I look for? Try “Find Python developer jobs in Bengaluru.”"
            : turn.reply,
          jobs: turn.jobs,
          citations: turn.citations,
          ...(input.attachment && { resumeAccepted: !!turn.profile }),
        })
      }
      if (operation === "POST /api/v1/attachments")
        return await withUpload(request, (requestId, attachment) =>
          dispatch({ requestId, text: "Résumé upload", attachment }),
        )
      const feedback = operation === "PUT /api/v1/feedback"
      if (!feedback && operation !== "POST /api/v1/messages")
        return error(404, "not_found")
      if (
        !/^application\/json(?:;|$)/i.test(
          request.headers.get("content-type") ?? "",
        )
      )
        return error(415, "json_required")
      const body = await readJson(request, feedback ? 2048 : 32768)
      if (!body.ok) return error(body.status, "invalid_body")
      if (feedback) {
        const parsed = vote.safeParse(body.value)
        if (!parsed.success) return error(400, "invalid_feedback")
        const { turnId, rating } = parsed.data
        const saved = await db.query(
          `
          INSERT INTO feedback(turn_id,rating)
          SELECT t.id,$3 FROM turns t JOIN threads h ON h.id=t.thread_id
          JOIN guest_sessions g ON g.id=h.owner_id
          WHERE g.token_hash=$1 AND t.id=$2 AND t.status='completed'
          ON CONFLICT(turn_id) DO UPDATE SET rating=excluded.rating,updated_at=clock_timestamp()`,
          [hash, turnId, rating],
        )
        return saved.rowCount
          ? respond(200, { turnId, rating })
          : error(404, "not_found")
      }
      const parsed = z
        .strictObject({ text: submission.shape.text })
        .safeParse(body.value)
      const requestId = z.uuid().safeParse(request.headers.get("x-request-id"))
      if (!parsed.success || !requestId.success)
        return error(400, "invalid_message")
      return await dispatch({
        requestId: requestId.data,
        text: parsed.data.text,
      })
    } catch {
      return error(503, "unavailable")
    }
  }
