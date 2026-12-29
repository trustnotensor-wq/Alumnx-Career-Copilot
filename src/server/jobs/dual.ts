import { readListings, reconcileJobs, type Job } from "@/server/jobs/normalize"
import type { JobsClient } from "@/server/jobs/search"

export const dualSearch = async (
  client: JobsClient,
  keyword: string,
  resumeText: string,
  deadline = Date.now() + 5000,
) => {
  const until = Math.min(deadline, Date.now() + 5000)
  const search = async (method: Job["method"], args: object) => {
    const remaining = until - Date.now()
    if (!(remaining > 0)) throw Error("Search expired")
    // The transport owns cancellation and releases its slot on settlement.
    // Also bound how long this turn waits, even for an unresponsive adapter.
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const raw = await Promise.race([
        client(method, { ...args, topN: 5 }, until),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Error("Search expired")), remaining)
        }),
      ])
      return readListings(raw, method, new Date().toISOString())
    } finally {
      clearTimeout(timer)
    }
  }
  const results = await Promise.allSettled([
    search("search_jobs_by_keyword", { keyword }),
    search("search_jobs_by_resume", { resumeText }),
  ])
  const successes = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  )
  const failed = results[0].status === "rejected" ? "keyword" : "résumé"
  const originals = successes.flatMap(({ listings }) =>
    listings
      .slice(0, 5)
      .map((source, portalOrder) => ({ ...source, portalOrder })),
  )
  const { jobs, rejected } = reconcileJobs(originals)
  const skipped = rejected || successes.some((source) => source.rejected)
  return {
    jobs,
    retrievedAt: new Date().toISOString(),
    unavailable: successes.length === 0,
    coverage:
      [
        "Keyword and résumé searches unavailable. Please try again shortly.",
        `Partial coverage · ${failed} search unavailable.`,
        "Searched by keyword and résumé.",
      ][successes.length] +
      (skipped ? " I skipped listings I couldn’t verify." : ""),
  }
}
