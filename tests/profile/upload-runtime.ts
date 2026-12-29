// Run against the existing Next.js Node server with node --test tests/profile/upload-runtime.ts.
// Bun's fetch pool is not the application's HTTP runtime.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { Agent, request } from "node:http"
import { test } from "node:test"

test("a pooled client can immediately upload after an oversized résumé", async (t) => {
  const agent = new Agent({ keepAlive: true, maxSockets: 1 })
  t.after(() => agent.destroy())
  const root = "http://localhost:3000/api/threads"
  const pdf = readFileSync(
    new URL("../fixtures/resume/candidate.pdf", import.meta.url),
  )
  let cookie = ""
  const send = (method: string, url: string, body?: Buffer) =>
    new Promise<{
      status?: number
      connection?: string
      reused: boolean
      text: string
    }>((resolve, reject) => {
      const headers = body
        ? {
            cookie,
            "content-type": "application/pdf",
            "content-length": body.length,
            "x-request-id": crypto.randomUUID(),
            "x-resume-type": "pdf",
            "x-resume-consent": "true",
          }
        : { cookie }
      const call = request(url, { method, agent, headers }, (res) => {
        cookie = res.headers["set-cookie"]?.[0].split(";")[0] ?? cookie
        let text = ""
        res.setEncoding("utf8")
        res.on("data", (chunk) => (text += chunk))
        res.on("error", reject)
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            connection: res.headers.connection,
            reused: call.reusedSocket,
            text,
          }),
        )
      })
      call.on("error", reject)
      call.setTimeout(15000, () => call.destroy(Error("Upload timed out")))
      call.end(body)
    })

  assert.equal((await send("GET", root)).status, 200)
  const created = await send("POST", root)
  assert.equal(created.status, 201)
  const thread = root + "/" + JSON.parse(created.text).id
  try {
    const turns = thread + "/turns"
    const oversized = Buffer.alloc(5242881)
    pdf.copy(oversized)
    const rejected = await send("POST", turns, oversized)
    const accepted = await send("POST", turns, pdf)
    assert.equal(rejected.reused, true)
    assert.equal(rejected.status, 413)
    assert.equal(rejected.connection, "close")
    assert.equal(accepted.reused, false)
    assert.equal(accepted.status, 200)
    assert.equal(JSON.parse(accepted.text).profile.revision, 1)
    const history = JSON.parse((await send("GET", thread)).text)
    assert.equal(history.turns.length, 1)
    assert.equal(history.profile.experienceMonths, 36)
  } finally {
    assert.equal((await send("DELETE", thread)).status, 204)
  }
})
