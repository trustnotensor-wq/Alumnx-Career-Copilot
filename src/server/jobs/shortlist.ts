import type { Snapshot } from "@db/jobs/snapshot"
import { dualSearch } from "@/server/jobs/dual"
import {
  mentionsSalary,
  resolveQuery,
  salaryPrompt,
  type RoleQuery,
} from "@/server/jobs/query"
import { describeQuery } from "@/server/jobs/compare"
import { rankJobs, type RankedJob } from "@/server/jobs/rank"
import type { JobsClient, SearchResult } from "@/server/jobs/search"
import type { ProfileEvidence } from "@/server/profile/extract"

type Profile = ProfileEvidence & { revision: number }
type Result = Omit<SearchResult, "jobs"> & {
  jobs: RankedJob[]
  snapshot?: Snapshot
}

const redacted = (profile: Profile) =>
  [profile.skills, profile.qualifications, profile.experience]
    .flatMap((group) => group.map((fact) => fact.value))
    .join(", ")

const target = (text: string, previous: RoleQuery | null) => {
  const query = resolveQuery(
    text.trim().replace(/[.!]?\s*here['’]s my (?:résumé|resume|cv)[.!]?$/i, ""),
    previous,
  )
  if (query && /^applied ai$/i.test(query.keyword))
    query.keyword = "AI Engineer"
  return query
}

export const shortlist = async (
  client: JobsClient,
  text: string,
  deadline: number,
  previous: RoleQuery | null,
  profile: Profile,
): Promise<Result> => {
  const query = target(text, previous)
  if (!query) {
    const reply = mentionsSalary(text)
      ? salaryPrompt
      : "Which role and filters should I use? Try “Find AI Engineer jobs in Bengaluru only”."
    return { reply, clarification: reply, jobs: [], cards: [] }
  }
  const {
    jobs: pool,
    coverage,
    retrievedAt,
    unavailable,
  } = await dualSearch(client, query.keyword, redacted(profile), deadline)
  if (unavailable)
    return {
      reply: coverage,
      jobs: [],
      cards: [],
      jobSearch: { query, retrievedAt, status: "unavailable" },
    }
  const { fits, uncertain, excluded } = rankJobs(pool, profile, query)
  const jobs = fits.slice(0, 3)
  const subject = describeQuery(query)
  const outcome = jobs.length
    ? `${jobs.length} supported ${jobs.length === 1 ? "fit" : "fits"} for ${subject}.`
    : `No supported fits for ${subject}. ${uncertain.length ? "Some details need confirmation." : excluded.length ? "The listings conflict with your criteria." : "No listings returned."} Which condition, if any, would you change?`
  return {
    reply: `${outcome} ${coverage} Redaction may hide relevant evidence.`,
    jobs,
    cards: jobs.map((job) => job.id),
    jobSearch: {
      query,
      retrievedAt,
      status: jobs.length ? "found" : pool.length ? "filtered" : "empty",
    },
    snapshot: {
      revision: profile.revision,
      coverage,
      retrievedAt,
      uncertain,
      excluded,
      remaining: fits.slice(3),
    },
  }
}

export const explainSaved = (
  saved: Result | undefined,
  id: string,
  revision: number | undefined,
  question: string,
) => {
  const snapshot = saved?.snapshot
  const job = saved?.jobs.find((job) => job.id === id)
  if (!snapshot || snapshot.revision !== revision || !job || !("checks" in job))
    return { reply: "Which saved job should I explain?" }
  const senior = /\bsenior\b/i.test(question)
    ? snapshot.excluded.filter((other) => /\bsenior\b/i.test(other.title))
    : []
  const reply = [
    "Snapshot · " + snapshot.retrievedAt,
    [job.title, job.company].filter(Boolean).join(" · "),
    "Why it fits",
    ...job.checks,
    ...job.reasons.map(
      ({ value, fact }) => value + " ↔ résumé “" + fact.excerpt + "”",
    ),
    "The catch",
    ...job.concerns,
    "Confirm availability with the employer.",
    ...senior.map(
      (other) =>
        "Excluded · " + other.title + " · " + other.concerns.join(" · "),
    ),
  ].join("\n")
  return { reply }
}
