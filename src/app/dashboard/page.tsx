import { cookies } from "next/headers"
import { authorized, reviewerCookie } from "@/server/review/auth"
import { report } from "@/server/review/report"
import { pool } from "@/server/runtime"
import { Overview } from "@/features/review/Overview"
import { Conversations } from "@/features/review/Conversations"

export const metadata = { title: "Reviewer dashboard · Alumnx Career Copilot" }

const Dashboard = async ({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>
}) => {
  const allowed = authorized((await cookies()).get(reviewerCookie)?.value)
  const denied = !allowed && !!(await searchParams).denied
  if (!allowed)
    return (
      <main className="grid min-h-dvh place-items-center bg-[#edf3ef] px-5 text-[#153f3a]">
        <form
          method="post"
          action="/api/review"
          className="min-w-0 w-full max-w-sm rounded-2xl border border-teal-900/10 bg-white p-5 shadow-sm sm:p-8"
        >
          <p className="text-sm font-medium text-teal-700">
            Alumnx Career Copilot
          </p>
          <h1 className="mb-6 mt-1 text-2xl font-semibold tracking-tight">
            Reviewer sign-in
          </h1>
          <label className="text-sm">
            Reviewer key
            <input
              name="key"
              required
              type="password"
              autoComplete="current-password"
              aria-invalid={denied}
              aria-describedby={denied ? "reviewer-error" : undefined}
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-500 px-3 py-2 text-base"
            />
          </label>
          {denied && (
            <p id="reviewer-error" role="alert" className="mt-2 text-sm text-red-700">
              Sign-in failed. Check your reviewer key.
            </p>
          )}
          <button className="mt-5 w-full rounded-lg bg-teal-800 px-4 py-3 font-semibold text-white">
            Open dashboard
          </button>
        </form>
      </main>
    )
  const data = await report(pool)
  return (
    <main className="min-h-dvh [overflow-wrap:anywhere] bg-[#f5f6f1] text-[#173d38]">
      <header className="bg-[#074f46] text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <span className="font-medium">Alumnx Career Copilot</span>
          <form action="/api/review" method="post">
            <button
              name="action"
              value="logout"
              className="min-h-11 rounded-lg border border-white/50 px-3 py-2 text-sm"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-5 py-8 sm:py-12">
        <h1 className="text-3xl font-semibold tracking-tight">
          Agent performance
        </h1>
        <p className="mb-6 mt-2 text-sm text-slate-600">
          Latest 1,000 turns · Newest first · Reload for updated results.
          Simulated costs use fictional rates.
        </p>
        <Overview data={data} />
        <Conversations data={data} />
      </div>
    </main>
  )
}
export default Dashboard
