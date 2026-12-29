import { expect, test } from "bun:test"
import { withUpload } from "@/server/profile/upload"

const request = (headers = {}, body: BodyInit = "fictional") =>
  new Request("http://localhost", {
    method: "POST",
    body,
    headers: {
      "x-request-id": crypto.randomUUID(),
      "x-resume-type": "pdf",
      "content-type": "application/octet-stream",
      "x-resume-consent": "true",
      ...headers,
    },
  })

const accept = async () => new Response(null, { status: 201 })
test("reject missing permission, unsupported types and oversized declarations before reading", async () => {
  for (const [headers, status] of [
    [{ "x-resume-consent": "false" }, 403],
    [{ "x-resume-type": "docm" }, 415],
    [{ "content-length": "5242881" }, 413],
  ] as const) {
    const input = request(headers)
    const response = await withUpload(input, accept)
    expect(response.status).toBe(status)
    expect(response.headers.get("connection")).toBe("close")
    expect(input.bodyUsed).toBe(false)
  }
})

test("bound actual streamed bytes, refuse a third upload without reading and release slots", async () => {
  const held = Promise.withResolvers<Response>()
  const work = [
    withUpload(request(), () => held.promise),
    withUpload(request(), () => held.promise),
  ]
  const excess = request()
  try {
    expect((await withUpload(excess, accept)).status).toBe(429)
    expect(excess.bodyUsed).toBe(false)
  } finally {
    held.resolve(new Response())
    await Promise.all(work)
  }
  expect(
    (await withUpload(request({}, new Uint8Array(5242881)), accept)).status,
  ).toBe(413)
  expect(
    (await withUpload(request({}, new Uint8Array(5242880)), accept)).status,
  ).toBe(201)
})
