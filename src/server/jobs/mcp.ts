import { containsPrivateContact } from "@/server/jobs/contact"
import axios from "axios"
import { Readable } from "node:stream"
import { z } from "zod"

type Code = "denied" | "unavailable" | "busy" | "timeout" | "malformed"
export class JobsError extends Error {
  constructor(readonly code: Code) {
    super(code)
  }
}

const topN = z.number().int().min(1).max(50).optional()
const keyword = z.strictObject({
  keyword: z.string().trim().min(1).max(160).refine((text) => !containsPrivateContact(text)),
  topN,
})
const resume = z.strictObject({
  // The shortlist sends a comma-separated projection. Canonical employment
  // periods and degree abbreviations resemble numbers and private domains.
  resumeText: z.string().trim().min(1).max(64000).refine((text) =>
    text.split(",").every((part) => !containsPrivateContact(part.trim()
      .replace(/^(?:19|20)\d\d-(?:0[1-9]|1[0-2]) – (?:19|20)\d\d-(?:0[1-9]|1[0-2])$/, "")
      .replace(/^(?:[bm]\.(?:tech|sc|ca|ba)|ph\.d)(?= |$)/i, ""))),
  ),
  topN,
})

type Fetcher = (url: string, init: RequestInit) => Promise<Response>

// Keep the credential-bearing endpoint away from Next's fetch instrumentation.
const http: Fetcher = async (url, init) => {
  const reply = await axios.post<Readable>(url, init.body, {
    adapter: "http",
    headers: init.headers as Record<string, string>,
    responseType: "stream",
    maxRedirects: 0,
    signal: init.signal ?? undefined,
    validateStatus: () => true,
  })
  const headers = new Headers()
  for (const key of ["content-type", "mcp-session-id", "retry-after"]) {
    const value = reply.headers[key]
    if (typeof value === "string") headers.set(key, value)
  }
  if (reply.status === 204) reply.data.resume()
  return new Response(
    reply.status === 204
      ? null
      : (Readable.toWeb(reply.data) as unknown as ReadableStream),
    { status: reply.status, headers },
  )
}

const decode = (text: string) => {
  try {
    return JSON.parse(text)
  } catch {
    throw new JobsError("malformed")
  }
}

const readRpc = async (response: Response) => {
  const reader = response.body?.getReader()
  if (!reader) throw new JobsError("malformed")
  const streaming = response.headers
    .get("content-type")
    ?.startsWith("text/event-stream")
  const decoder = new TextDecoder()
  let bytes = 0
  let buffer = ""
  try {
    while (true) {
      const { done, value } = await reader.read()
      bytes += value?.byteLength ?? 0
      if (bytes > 1024 * 1024) throw new JobsError("malformed")
      buffer += decoder.decode(value, { stream: !done })
      if (streaming) {
        const events = buffer.split(/\r?\n\r?\n/)
        buffer = events.pop()!
        for (const event of events) {
          const data = event
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5))
            .join("\n")
          if (!data.trim()) continue
          const message = decode(data)
          if (message?.id !== undefined) return message
        }
      }
      if (done) return decode(buffer)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

const search = async (
  endpoint: string,
  fetcher: Fetcher,
  name: string,
  args: unknown,
  signal: AbortSignal,
) => {
  // Check each response even when the portal echoes just a credential
  // fragment in an otherwise valid listing. Never return such a listing.
  const target = new URL(endpoint)
  const privateValues = new Set([
    endpoint,
    ...target.pathname.split("/").filter((part) => part.length >= 16),
    ...Array.from(target.searchParams.values()).filter((part) => part.length >= 8),
  ])
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  }
  const post = async (method: string, params: unknown, id?: number) => {
    if (signal.aborted) throw new JobsError("timeout")
    if (Date.now() < cooldownUntil) throw new JobsError("busy")
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { ...headers },
      redirect: "error",
      signal,
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    })
    if (!response.ok) {
      const retry = response.headers.get("retry-after")
      const busy = response.status === 429 || (response.status === 503 && retry)
      if (busy) {
        const until =
          retry && Number.isFinite(Number(retry))
            ? Date.now() + 1000 * Number(retry)
            : Date.parse(retry ?? "")
        cooldownUntil = Math.max(
          cooldownUntil,
          Number.isFinite(until) ? until : Date.now() + 1000,
        )
      }
      await response.body?.cancel()
      throw new JobsError(busy ? "busy" : "unavailable")
    }
    if (id === undefined) {
      await response.body?.cancel()
      return
    }
    const session = response.headers.get("mcp-session-id")
    if (session) {
      headers["Mcp-Session-Id"] = session
      if (session.length >= 8) privateValues.add(session)
    }
    const payload = await readRpc(response)
    if (payload?.id !== id || payload.jsonrpc !== "2.0")
      throw new JobsError("malformed")
    if (payload.error || payload.result?.isError)
      throw new JobsError("unavailable")
    if (!payload.result) throw new JobsError("malformed")
    const body = JSON.stringify(payload.result).toLowerCase()
    for (const secret of privateValues) {
      if (
        body.includes(secret.toLowerCase()) ||
        body.includes(encodeURIComponent(secret).toLowerCase())
      ) throw new JobsError("malformed")
    }
    return payload.result
  }
  const hello = await post(
    "initialize",
    {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "career-copilot", version: "1.0" },
    },
    1,
  )
  if (
    !["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"].includes(
      hello.protocolVersion,
    )
  )
    throw new JobsError("malformed")
  headers["Mcp-Protocol-Version"] = hello.protocolVersion
  await post("notifications/initialized", {})
  return post("tools/call", { name, arguments: args }, 2)
}
let cooldownUntil = 0
let inFlight = 0
export const createJobsClient =
  (endpoint = process.env.ALUMNX_MCP_URL, fetcher: Fetcher = http) =>
  async (method: string, args: unknown, deadline: number): Promise<unknown> => {
    const schema =
      method === "search_jobs_by_keyword"
        ? keyword
        : method === "search_jobs_by_resume"
          ? resume
          : null
    const parsed = schema?.safeParse(args)
    if (!parsed?.success) throw new JobsError("denied")
    if (
      !endpoint ||
      !URL.canParse(endpoint) ||
      new URL(endpoint).protocol !== "https:"
    )
      throw new JobsError("unavailable")
    const remaining = Math.min(5000, deadline - Date.now())
    if (!Number.isFinite(remaining) || remaining <= 0)
      throw new JobsError("timeout")
    if (inFlight >= 4) throw new JobsError("busy")
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(() => controller.abort(), remaining)
    inFlight++
    // Keep the slot until the transport actually settles, even after timeout.
    const task = search(endpoint, fetcher, method, parsed.data, signal).finally(
      () => {
        clearTimeout(timer)
        inFlight--
      },
    )
    try {
      return await Promise.race([
        task,
        new Promise<never>((_, reject) =>
          signal.addEventListener(
            "abort",
            () => reject(new JobsError("timeout")),
            { once: true },
          ),
        ),
      ])
    } catch (error) {
      if (signal.aborted) throw new JobsError("timeout")
      throw error instanceof JobsError ? error : new JobsError("unavailable")
    }
  }
