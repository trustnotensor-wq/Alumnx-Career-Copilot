import { createHash } from "node:crypto"
import { z } from "zod"

const maxBytes = 5 * 1024 * 1024
const types = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}
const reject = (status: number, error: string) =>
  Response.json(
    { error },
    {
      status,
      headers: {
        "Cache-Control": "private, no-store",
        // Do not reuse a connection with an unread request body.
        Connection: "close",
        ...(status === 429 ? { "Retry-After": "1" } : {}),
      },
    },
  )

export type Attachment = { file: File; digest: string }

export const withUpload = async (
  request: Request,
  accept: (requestId: string, attachment: Attachment) => Promise<Response>,
) => {
  const headers = request.headers
  if (headers.get("x-resume-consent") !== "true")
    return reject(403, "Consent required before upload.")
  const id = z.uuid().safeParse(headers.get("x-request-id"))
  if (!id.success) return reject(400, "Invalid request ID.")
  const kind = z
    .enum(["pdf", "doc", "docx"])
    .safeParse(headers.get("x-resume-type"))
  const mime = headers.get("content-type")
  if (
    !kind.success ||
    (mime !== "application/octet-stream" && mime !== types[kind.data])
  )
    return reject(415, "Choose a PDF, DOC or DOCX file.")
  if (Number(headers.get("content-length")) > maxBytes)
    return reject(413, "Choose a file up to 5 MiB.")
  if (active >= 2) return reject(429, "Résumé readers busy. Try again shortly.")
  const reader = request.body?.getReader()
  if (!reader) return reject(400, "Choose a nonempty file.")
  active++
  let expired = false
  const timer = setTimeout(() => {
    expired = true
    void reader.cancel().catch(() => {})
  }, 10000)
  try {
    const bytes = Buffer.alloc(maxBytes)
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (expired) return reject(408, "Upload timed out. Try again.")
      if (done) break
      if (size + value.length > maxBytes) {
        void reader.cancel().catch(() => {})
        return reject(413, "Choose a file up to 5 MiB.")
      }
      bytes.set(value, size)
      size += value.length
    }
    clearTimeout(timer)
    if (!size) return reject(400, "Choose a nonempty file.")
    const data = bytes.subarray(0, size)
    const digest = createHash("sha256")
      .update(kind.data)
      .update(data)
      .digest("hex")
    const file = new File([data], "resume." + kind.data, {
      type: types[kind.data],
    })
    bytes.fill(0)
    return await accept(id.data, { file, digest })
  } finally {
    clearTimeout(timer)
    reader.releaseLock()
    active--
  }
}

let active = 0
