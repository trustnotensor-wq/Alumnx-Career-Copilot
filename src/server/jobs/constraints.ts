import type { Job } from "@/server/jobs/normalize"
import type { RoleQuery } from "@/server/jobs/query"
import { salaryCheck, salaryLabel } from "@/server/jobs/salary"

export const cityName = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/\s*\((?:hybrid|remote|office|on[- ]?site)\)$/, "")
    .replace(
      /^(?:bangalore|bengaluru)\s*\((?:bangalore|bengaluru)\)$/,
      "bengaluru",
    )
    .replace(/^bangalore$/, "bengaluru")
    .replace(/^pan[- ]?india$/, "india")
    .replace(/^(?:gurgaon|gurugram)\s*\((?:gurgaon|gurugram)\)$/, "gurugram")
    .replace(/^gurgaon$/, "gurugram")

// Keep absent or coarse evidence distinct from a contradictory portal field.
export const locationCheck = (location: string | null, city: string) => {
  const places =
    location
      ?.replace(/\bn\/a\b/gi, "unknown")
      .split(/[,|/;]|\s+(?:or|[–—-])\s+/i)
      .map(cityName) ?? []
  const requested = city.split(" or ").map(cityName)
  if (requested.some((name) => places.includes(name))) return true
  // A city by itself does not establish the country of eligibility.
  if (requested.includes("india")) return null
  if (
    !places.length ||
    places.every((value) =>
      /^(?:pan[- ]?)?india$|^(remote|anywhere|unspecified|not specified|unknown|n\/a)$/.test(
        value,
      ),
    )
  )
    return null
  return false
}
export const modeCheck = (value: string | null, mode: string) => {
  const normalized = value
    ?.trim()
    .toLowerCase()
    .replace(
      /^(?:on[- ]?site|wfo|work[- ]from[- ]office|in[- ]office)$/,
      "office",
    )
    .replace(/^(?:wfh|work[- ]from[- ]home|(?:fully|100%) remote)$/, "remote")
  return normalized && ["office", "hybrid", "remote"].includes(normalized)
    ? normalized === mode
    : null
}

export const applyConstraints = (
  listings: Job[],
  { city, mode, salary }: RoleQuery,
) => {
  const matches: Job[] = []
  const uncertain: (Job & { unconfirmed: string[] })[] = []
  for (const job of listings) {
    const location = city ? locationCheck(job.location, city) : true
    const work = mode ? modeCheck(job.mode, mode) : true
    const pay = salary ? salaryCheck(job.salary, salary) : true
    if (location === false || work === false || pay === false) continue
    const unconfirmed: string[] = []
    if (city && location === null) unconfirmed.push(city)
    if (mode && work === null) unconfirmed.push(mode)
    if (salary && pay === null) unconfirmed.push(salaryLabel(salary))
    if (unconfirmed.length) uncertain.push({ ...job, unconfirmed })
    else matches.push(job)
  }
  return { matches, uncertain }
}
