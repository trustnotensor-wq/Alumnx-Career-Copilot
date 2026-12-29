import { expect, test } from "bun:test"
import { reviewSession, authorized } from "@/server/review/auth"

const origin = "https://review.example"
const submit = (form: Record<string, string>, site = origin) =>
  reviewSession(
    new Request(origin + "/api/review", {
      method: "POST",
      headers: { origin: site },
      body: new URLSearchParams(form),
    }),
  )

test("review access rejects bad origins, oversized requests, absent keys and forged, rotated or expired sessions", async () => {
  const original = process.env.REVIEWER_KEY
  const key = crypto.randomUUID()
  try {
    process.env.REVIEWER_KEY = key
    expect((await submit({ key }, "https://other.example")).status).toBe(403)
    expect(
      (await submit({ key: "wrong" })).headers.has("set-cookie"),
    ).toBeFalse()
    const res = await submit({ key })
    const cookie = res.headers.get("set-cookie")!
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("SameSite=Strict")
    expect(cookie).toContain("Secure")
    expect(cookie).not.toContain(key)
    const token = cookie.split(";")[0].split("=")[1]
    expect(authorized(token)).toBeTrue()
    expect(authorized(token + ".extra")).toBeFalse()
    expect(authorized(token + ".")).toBeFalse()
    expect(authorized("1." + token.split(".")[1])).toBeFalse()
    expect(
      (await submit({ action: "logout" })).headers.get("set-cookie"),
    ).toContain("Max-Age=0")
    process.env.REVIEWER_KEY = crypto.randomUUID()
    expect(authorized(token)).toBeFalse()
    delete process.env.REVIEWER_KEY
    expect((await submit({ key: "" })).headers.has("set-cookie")).toBeFalse()
    expect((await submit({ key: "x".repeat(8192) })).status).toBe(413)
  } finally {
    if (original === undefined) delete process.env.REVIEWER_KEY
    else process.env.REVIEWER_KEY = original
  }
})

test("reviewer authentication rejects malformed media types and cross-site browser requests", async () => {
  for (const headers of [
    { "content-type": "application/x-www-form-urlencoded-other", "sec-fetch-site": "same-origin" },
    { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "cross-site" },
  ] as const) {
    const response = await reviewSession(new Request(origin + "/api/review", {
      method: "POST",
      headers: { origin, ...headers },
      body: "action=logout",
    }))
    expect(response.status).toBe(403)
    expect(response.headers.has("set-cookie")).toBeFalse()
  }
})

test("dashboard form navigation preserves same-origin POST identity and hides external referrers", async () => {
  const { default: config } = await import("../next.config")
  const rules = await config.headers!()
  const policy = rules
    .filter(rule => ["/:path*", "/dashboard"].includes(rule.source))
    .flatMap(rule => rule.headers)
    .findLast(header => header.key.toLowerCase() === "referrer-policy")
  expect(policy?.value).toBe("same-origin")
  expect((await submit({key:"invalid"},"null")).status).toBe(403)
})
