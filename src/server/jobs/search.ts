import { applyConstraints } from "@/server/jobs/constraints"
import {
  mentionsSalary,
  resolveQuery,
  salaryPrompt,
  type RoleQuery,
} from "@/server/jobs/query"
import { salaryLabel } from "@/server/jobs/salary"
import { normalizeJobs, type Job } from "@/server/jobs/normalize"
import { JobsError, type createJobsClient } from "@/server/jobs/mcp"

export type JobsClient = ReturnType<typeof createJobsClient>
export type Listing = Job & { unconfirmed?: string[] }
export type SearchResult = {
  reply: string
  cards: string[]
  jobs: Listing[]
  clarification?: string
  jobSearch?: {
    query: RoleQuery
    retrievedAt: string
    status: keyof typeof failures | "empty" | "found" | "filtered"
  }
}

const failures = {
  busy: "Alumnx Jobs is busy. Please try again shortly.",
  unavailable:
    "Alumnx Jobs is temporarily unavailable. Please try again shortly.",
  timeout: "Alumnx Jobs didn’t respond in time. Please try again.",
  malformed:
    "I couldn’t verify the listings from Alumnx Jobs. Please try again shortly.",
}
export const searchJobs = async (
  call: JobsClient,
  text: string,
  deadline: number,
  lastSearch: RoleQuery | null = null,
): Promise<SearchResult> => {
  const query = resolveQuery(text, lastSearch)
  if (!query) {
    const reply = mentionsSalary(text)
      ? salaryPrompt
      : "Which role or skill should I look for? Try “AI Engineer” or “Python”."
    return { reply, clarification: reply, jobs: [], cards: [] }
  }
  const method = "search_jobs_by_keyword"
  const none = (
    status: keyof typeof failures | "empty",
    reply: string,
  ): SearchResult => ({
    reply,
    jobs: [],
    cards: [],
    jobSearch: { status, query, retrievedAt: new Date().toISOString() },
  })
  let raw: unknown
  try {
    raw = await call(method, { keyword: query.keyword, topN: 5 }, deadline)
  } catch (error) {
    const code =
      error instanceof JobsError && error.code !== "denied"
        ? error.code
        : "unavailable"
    return none(code, failures[code])
  }
  const retrievedAt = new Date().toISOString()
  let parsed
  try {
    parsed = normalizeJobs(raw, method, retrievedAt)
  } catch {
    return none("malformed", failures.malformed)
  }
  if (!parsed.jobs.length)
    return none(
      "empty",
      `Alumnx Jobs returned no active listings for “${query.keyword}”. Would you like to try another role or skill?`,
    )
  const { matches, uncertain } = applyConstraints(
    parsed.jobs.slice(0, 5),
    query,
  )
  const jobs = [...matches, ...uncertain]
  const filters = [
    query.city,
    query.mode,
    query.salary && salaryLabel(query.salary),
  ]
    .filter(Boolean)
    .join(" · ")
  const subject = `“${query.keyword}”${filters ? " (" + filters + ")" : ""}`
  const skipped = parsed.rejected
    ? " I skipped listings I couldn’t verify."
    : ""
  const count = jobs.length === 1 ? "1 listing" : jobs.length + " listings"
  const check = uncertain.length
    ? " Check the marked details before applying."
    : ""
  const reply = jobs.length
    ? `Alumnx Jobs returned ${count} to review for ${subject}.${check} I haven’t checked your eligibility.`
    : `None of the returned listings met your filters for ${subject}. Would you like to change a filter?`
  return {
    reply: reply + skipped,
    jobs,
    cards: jobs.map((job) => job.id),
    jobSearch: {
      query,
      retrievedAt,
      status: jobs.length ? "found" : "filtered",
    },
  }
}
