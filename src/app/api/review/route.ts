import { cookies } from "next/headers"
import { authorized, reviewerCookie, reviewSession } from "@/server/review/auth"
import { report } from "@/server/review/report"
import { pool } from "@/server/runtime"

export const POST = reviewSession

export const GET = async () => {
  const headers = { "Cache-Control": "private, no-store" }
  if (!authorized((await cookies()).get(reviewerCookie)?.value))
    return new Response(null, { status: 401, headers })
  return Response.json(await report(pool), { headers })
}
