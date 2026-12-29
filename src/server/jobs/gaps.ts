import type { RankedJob } from "@/server/jobs/rank"
import {
  skillKey,
  type Fact,
  type ProfileEvidence,
} from "@/server/profile/extract"

type Gap = { skill: string; required: string[]; mentioned: string[] }
export type GapReport = {
  revision: number
  jobs: RankedJob[]
  gaps: Gap[]
  matched: Fact[]
  unknown: string[]
}

const count = (gap: Gap) => gap.required.length + gap.mentioned.length

export const analyzeGaps = (
  selected: RankedJob[],
  profile: ProfileEvidence & { revision: number },
): GapReport => {
  const jobs = [...new Map(selected.map((job) => [job.id, job])).values()]
  const listed = new Map<string, Gap>()
  const unknown: string[] = []
  for (const job of jobs) {
    const seen = new Set<string>()
    for (const field of ["requiredSkills", "skills"] as const) {
      for (const skill of job[field] ?? []) {
        const key = skillKey(skill)
        if (!key || seen.has(key)) continue
        seen.add(key)
        const gap: Gap = listed.get(key) ?? {
          skill,
          required: [],
          mentioned: [],
        }
        if (field === "requiredSkills") gap.required.push(job.id)
        else gap.mentioned.push(job.id)
        listed.set(key, gap)
      }
    }
    if (!seen.size) unknown.push(job.id)
  }
  const matched: Fact[] = []
  for (const fact of profile.skills) {
    const { value, start, end, excerpt } = fact
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end > excerpt.length ||
      end <= start
    )
      continue
    const key = skillKey(value)
    if (key === skillKey(excerpt.slice(start, end)) && listed.delete(key))
      matched.push(fact)
  }
  return {
    revision: profile.revision,
    jobs,
    gaps: [...listed.values()].sort((a, b) => count(b) - count(a)),
    matched,
    unknown,
  }
}

export const gapSummary = (report: GapReport, priority: boolean) => {
  if (!report.jobs.length)
    return "Select a supported job to compare its listed skills with your résumé."
  const total =
    report.jobs.length +
    (report.jobs.length === 1 ? " selected job" : " selected jobs")
  const unknown = report.unknown.length
    ? ` Skill coverage is unknown for ${report.unknown.length} of ${total}.`
    : ""
  if (!report.gaps.length)
    return report.matched.length
      ? `Your résumé shows every documented skill I could compare across ${total}.` +
          unknown
      : unknown.trim()
  const highest = count(report.gaps[0])
  const leaders = report.gaps.filter((gap) => count(gap) === highest)
  const skills = leaders
    .map(
      (gap) =>
        `${gap.skill} (${gap.required.length} required, ${gap.mentioned.length} mentioned)`,
    )
    .join(", ")
  const lead =
    leaders.length > 1
      ? `Tied for the most mentions · ${skills}. Each appears in ${highest} of ${total}.`
      : priority
        ? `Start with ${skills}. It appears in the most listings among unverified skills, ${highest} of ${total}.`
        : `Most frequent unverified skill · ${skills} in ${highest} of ${total}.`
  return (
    lead +
    " I couldn’t verify this from your résumé. You may already know " +
    (leaders.length > 1 ? "these skills." : "this skill.") +
    unknown
  )
}
