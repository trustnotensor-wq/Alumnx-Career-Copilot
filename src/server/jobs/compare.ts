import type { Job } from "@/server/jobs/normalize"
import { salaryLabel } from "@/server/jobs/salary"
import type { RoleQuery } from "@/server/jobs/query"
import { rankJobs, type RankedJob } from "@/server/jobs/rank"
import type { ProfileEvidence } from "@/server/profile/extract"

export type Comparison = {
  before: string
  after: string
  added: string[]
  removed: string[]
  blocked: string[]
  unresolved: string[]
}

export const describeQuery = (query: RoleQuery) =>
  [
    query.keyword,
    query.city,
    query.mode,
    query.salary && salaryLabel(query.salary),
    query.preferredCity && "preferably in " + query.preferredCity,
    query.preferredMode && "preferably " + query.preferredMode,
  ]
    .filter(Boolean)
    .join(" · ")

const describe = (job: Job, reason: string) =>
  [
    job.title,
    job.company,
    reason.includes("Location · ") ? null : job.location,
    reason,
  ]
    .filter(Boolean)
    .join(" · ")

const blockingChecks = (job: RankedJob) =>
  describe(
    job,
    job.checks
      .filter((check) => /^(Conflict|Confirm) · /.test(check))
      .join(" / "),
  )

export const compareJobs = (
  pool: Job[],
  profile: ProfileEvidence & { revision: number },
  before: RoleQuery,
  after: RoleQuery,
) => {
  const previous = rankJobs(pool, profile, before)
  const current = rankJobs(pool, profile, after)
  const eligible = new Set(previous.fits.map((job) => job.id))
  const alreadyFit = (job: Job) => eligible.has(job.id)
  const added = current.fits
    .filter((job) => !alreadyFit(job))
    .map((job) =>
      describe(
        job,
        before.salary !== after.salary
          ? `Salary · ${job.salary ?? "unknown"} · ${after.salary ? salaryLabel(after.salary) : "no minimum"}`
          : before.city !== after.city
            ? `Location · ${job.location ?? "unknown"} · ${after.city ?? "any city"}`
            : `Work mode · ${job.mode ?? "unknown"} · ${after.mode ?? "any mode"}`,
      ),
    )
  const comparison: Comparison = {
    before: describeQuery(before),
    after: describeQuery(after),
    added,
    removed: [...current.excluded, ...current.uncertain]
      .filter(alreadyFit)
      .map(blockingChecks),
    blocked: current.excluded
      .filter((job) => !alreadyFit(job))
      .map(blockingChecks),
    unresolved: current.uncertain
      .filter((job) => !alreadyFit(job))
      .map(blockingChecks),
  }
  return { jobs: current.fits.slice(0, 3), comparison }
}
