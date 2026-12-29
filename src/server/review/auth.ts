import { createHmac, timingSafeEqual } from "node:crypto"

export const reviewerCookie = "career_reviewer"
const lifetime = 3600
const key = () => process.env.REVIEWER_KEY ?? ""
const equal = (a: string, b: string) => {
  const left = Buffer.from(a),
    right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}
const sign = (expiry: number) =>
  createHmac("sha256", key())
    .update("reviewer/" + expiry)
    .digest("hex")

export const authorized = (token?: string) => {
  if (!token || !/^\d{13}\.[a-f0-9]{64}$/.test(token) || key().length < 32)
    return false
  const [time, mac, extra] = token.split(".")
  const expiry = Number(time)
  return (
    !extra &&
    !!mac &&
    Number.isSafeInteger(expiry) &&
    expiry > Date.now() &&
    equal(mac, sign(expiry))
  )
}

export const reviewSession = async (request: Request) => {
  const url = new URL(request.url)
  const headers = new Headers({ "Cache-Control": "private, no-store" })
  const origin = request.headers.get("origin")
  if (
    !origin ||
    origin !==
      url.protocol + "//" + (request.headers.get("host") ?? url.host) ||
    !request.headers
      .get("content-type")
      ?.startsWith("application/x-www-form-urlencoded")
  )
    return new Response(null, { status: 403, headers })
  const limit = 2048
  const reader = request.body?.getReader()
  if (!reader) return new Response(null, { status: 400, headers })
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        void reader.cancel().catch(() => {})
        return new Response(null, { status: 413, headers })
      }
      chunks.push(value)
    }
  } catch {
    return new Response(null, { status: 400, headers })
  }
  const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"))
  const logout = form?.get("action") === "logout"
  const supplied = form?.get("key")
  const valid =
    typeof supplied === "string" && key().length >= 32 && equal(supplied, key())
  headers.set(
    "Location",
    valid || logout ? "/dashboard" : "/dashboard?denied=1",
  )
  if (valid || logout) {
    const expiry = Date.now() + lifetime * 1000
    const value = logout ? "" : expiry + "." + sign(expiry)
    const secure =
      process.env.NODE_ENV === "production" || url.protocol === "https:"
    headers.set(
      "Set-Cookie",
      reviewerCookie +
        "=" +
        value +
        "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
        (logout ? 0 : lifetime) +
        (secure ? "; Secure" : ""),
    )
  }
  return new Response(null, { status: 303, headers })
}
