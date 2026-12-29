import { locationCheck, modeCheck } from "@/server/jobs/constraints"
import { salaryCheck, salaryLabel } from "@/server/jobs/salary"
import type { Job } from "@/server/jobs/normalize"
import type { RoleQuery } from "@/server/jobs/query"
import {
  knownSkill,
  skillKey,
  type Fact,
  type ProfileEvidence,
} from "@/server/profile/extract"

type Reason = {
  field: "skills" | "requiredSkills" | "title" | "experience" | "qualifications"
  value: string
  fact: Fact
}
export type RankedJob = Job & {
  reasons: Reason[]
  concerns: string[]
  checks: string[]
}
type Profile = ProfileEvidence & { revision: number }
type Verdict = "fits" | "uncertain" | "excluded"

const experienceCheck = (value: string | null, months: number | null) => {
  if (!value || months == null) return null
  // Only compare total employment with a total requirement. A duration
  // tied to a particular skill or a preferred range needs confirmation.
  const text = value
    .trim()
    .toLowerCase()
    .replace(/(?: (?:of )?experience)?\.?$/, "")
  const duration = (amount: string, unit: string) =>
    Number(amount) * (unit.startsWith("y") ? 12 : 1)
  const range = text.match(
    /^(\d+(?:\.\d+)?)\s*(years?|yrs?|months?|mos?)?\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)\s*(years?|yrs?|months?|mos?)$/,
  )
  if (range) {
    const min = duration(range[1], range[2] ?? range[4])
    const max = duration(range[3], range[4])
    return max < min ? null : months >= min && months <= max
  }
  const bound = text.match(
    /^(?:(minimum|min\.?|at least|up to|maximum|max\.?)\s+)?(\d+(?:\.\d+)?)\s*(\+)?\s*(years?|yrs?|months?|mos?)$/,
  )
  if (!bound) return null
  const limit = duration(bound[2], bound[4])
  if (/^(up to|max)/.test(bound[1])) return bound[3] ? null : months <= limit
  return months >= limit
}

const key = (text: string) => text.trim().toLowerCase()
const degree = (text: string) =>
  key(text)
    .replaceAll(".", "")
    .replace(/^(bachelor|master)(?:['’]s)?(?: degree)?(?: of)?\b/, "$1")
    .replace(/^([bm]) ?tech\b/, (_, prefix) =>
      prefix === "b" ? "bachelor technology" : "master technology",
    )
    .replace(/^([bm]) ?sc\b/, (_, prefix) =>
      prefix === "b" ? "bachelor science" : "master science",
    )
    .replace(" in ", " ")
const skillEvidence = (profile: Profile, value: string) =>
  profile.skills.find(
    (fact) =>
      skillKey(fact.value) === skillKey(value) &&
      skillKey(fact.excerpt.slice(fact.start, fact.end)) === skillKey(value),
  )

const terms = (value: string) =>
  key(value)
    .replace(/\b(?:agentic|artificial intelligence)\b/g, "ai")
    .replace(/\bmachine[- ]learning\b/g, "ml")
    .replace(/\b(front|back)[- ]end\b/g, "$1end")
    .replace(/\bfull[- ]stack\b/g, "fullstack")
    .replace(
      /\b(engineer|developer|analyst|designer|scientist|manager|architect|specialist|consultant|intern)s\b/g,
      "$1",
    )
    .split(/[^\p{L}\d+#.]+/u)
    .filter(Boolean)
    .map(skillKey)

const roleAlignment = (job: Job, target: string) => {
  const title = terms(job.title)
  const requested = terms(target)
  if (title.join(" ") === requested.join(" ")) return 3
  if (requested.every((term) => title.includes(term))) return 2
  const tags = [...(job.skills ?? []), ...(job.requiredSkills ?? [])].map(
    skillKey,
  )
  const related = requested.every((term) => {
    if (title.includes(term)) return true
    if (term === "engineer" || term === "developer")
      return title.includes("developer") || title.includes("engineer")
    return tags.includes(term)
  })
  return related ? 1 : 0
}

const preferences = (job: Job, query: RoleQuery) => {
  const city = query.preferredCity
  const mode = query.preferredMode
  return (
    Number(!!city && locationCheck(job.location, city) === true) +
    Number(!!mode && modeCheck(job.mode, key(mode)) === true)
  )
}

const inspection = () => {
  const reasons: Reason[] = []
  const concerns: string[] = []
  const checks: string[] = []
  let conflict = false
  let unresolved = false
  const check = (result: boolean | null, note: string) => {
    checks.push(
      `${result === null ? "Confirm" : result ? "Pass" : "Conflict"} · ${note}`,
    )
    if (!result) concerns.push(note)
    conflict ||= result === false
    unresolved ||= result === null
  }

  const verdict = (): Verdict =>
    conflict ? "excluded" : unresolved ? "uncertain" : "fits"
  return { check, reasons, concerns, checks, verdict }
}

const checkEvidence = (
  job: Job,
  profile: Profile,
  { check, reasons, concerns }: ReturnType<typeof inspection>,
) => {
  for (const field of job.disputed ?? [])
    if (
      field === "qualifications" ||
      field === "requiredSkills" ||
      field === "title"
    )
      check(
        null,
        `Search results disagree about ${field === "requiredSkills" ? "required skills" : field}`,
      )
  for (const value of job.qualifications ?? []) {
    const fact = profile.qualifications.find(
      (f) =>
        (degree(f.value) + " ").startsWith(degree(value) + " ") &&
        degree(f.value) === degree(f.excerpt.slice(f.start, f.end)),
    )
    check(fact ? true : null, `Required qualification · ${value}`)
    if (fact) reasons.push({ field: "qualifications", value, fact })
  }
  for (const value of job.requiredSkills ?? []) {
    const fact = skillEvidence(profile, value)
    check(fact ? true : null, `Required skill · ${value}`)
    if (fact) reasons.push({ field: "requiredSkills", value, fact })
  }
  const missing: string[] = []
  const listed = new Set((job.requiredSkills ?? []).map(skillKey))
  for (const value of job.skills ?? []) {
    if (listed.has(skillKey(value))) continue
    listed.add(skillKey(value))
    const fact = skillEvidence(profile, value)
    if (fact) reasons.push({ field: "skills", value, fact })
    else missing.push(value)
  }
  const skills = reasons.filter(
    (r) => r.field === "skills" || r.field === "requiredSkills",
  )
  if (!listed.size) concerns.push("No agreed skill list · coverage unknown")
  if (skills.length) {
    check(
      true,
      "Listed skills · " + skills.map((reason) => reason.value).join(", "),
    )
  } else {
    const fact = profile.skills.find(
      ({ value }) =>
        skillEvidence(profile, value) &&
        new RegExp(
          "(?<![\\w+#.])" + RegExp.escape(value) + "(?![\\w+#.])",
          "i",
        ).test(job.title),
    )
    if (fact) reasons.push({ field: "title", value: job.title, fact })
    check(
      fact ? true : null,
      fact
        ? "Skill in the title · " + fact.value
        : "Relevant skill evidence unconfirmed",
    )
  }
  if (missing.length)
    concerns.push(
      "Listed skills unverified in your résumé · " + missing.join(", "),
    )
  return listed.size ? (listed.size - missing.length) / listed.size : null
}

const inspect = (job: Job, profile: Profile, query: RoleQuery) => {
  const review = inspection()
  const { check, reasons, concerns, checks } = review
  if (query.city)
    check(
      locationCheck(job.location, query.city),
      `Location · ${job.location ?? "unknown"} · requested ${query.city}`,
    )
  if (query.mode)
    check(
      modeCheck(job.mode, query.mode),
      `Work mode · ${job.mode ?? "unknown"} · requested ${query.mode}`,
    )

  if (query.salary) {
    const disputed = job.disputed?.includes("salary")
    const evidence = disputed
      ? "search results disagree"
      : (job.salary ?? "unknown")
    check(
      disputed ? null : salaryCheck(job.salary, query.salary),
      `Salary · ${evidence} · requested ${salaryLabel(query.salary)}`,
    )
  }

  const months = profile.experience.length ? profile.experienceMonths : null
  const duration =
    months == null
      ? "unknown"
      : months % 12
        ? months + " months"
        : months === 12
          ? "1 year"
          : months / 12 + " years"
  const years = experienceCheck(job.experience, months)
  check(
    years,
    `Experience · ${job.experience ?? "unknown"} · résumé shows ${duration}`,
  )

  const coverage = checkEvidence(job, profile, review)
  const alignment = roleAlignment(job, query.keyword)
  if (!alignment) check(null, `Confirm role relevance to ${query.keyword}`)
  // A search for a specific technology needs evidence of that technology.
  // Other listed skills may still be optional for a broader role search.
  const requestedSkill = knownSkill(query.keyword)
  if (requestedSkill && !skillEvidence(profile, requestedSkill))
    check(null, `Requested skill unverified in your résumé · ${requestedSkill}`)
  if (alignment === 1)
    concerns.push(
      `Related title · confirm the work matches your target of ${query.keyword}`,
    )
  if (years && job.experience)
    for (const fact of profile.experience)
      reasons.push({ field: "experience", value: job.experience, fact })

  return {
    verdict: review.verdict(),
    card: { ...job, reasons, concerns, checks },
    alignment,
    coverage,
    preferred: preferences(job, query),
  }
}

export const rankJobs = (jobs: Job[], profile: Profile, query: RoleQuery) => {
  const result: Record<Verdict, RankedJob[]> = {
    fits: [],
    uncertain: [],
    excluded: [],
  }
  const supported = []
  for (const [index, job] of jobs.entries()) {
    const review = inspect(job, profile, query)
    if (review.verdict === "fits")
      supported.push({ ...review, order: job.portalOrder ?? index })
    else result[review.verdict].push(review.card)
  }
  supported.sort(
    (a, b) =>
      b.alignment - a.alignment ||
      (b.coverage ?? -1) - (a.coverage ?? -1) ||
      b.preferred - a.preferred ||
      a.order - b.order ||
      (a.card.id < b.card.id ? -1 : a.card.id > b.card.id ? 1 : 0),
  )
  result.fits = supported.map((row) => row.card)
  return result
}
