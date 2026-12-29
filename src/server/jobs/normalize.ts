import { isPortalLink } from "@/server/jobs/portal-link"

export type Job = {
  id: string
  title: string
  company: string | null
  location: string | null
  experience: string | null
  mode: string | null
  salary?: string | null
  skills: string[] | null
  requiredSkills?: string[] | null
  qualifications?: string[] | null
  url: string
  method: "search_jobs_by_keyword" | "search_jobs_by_resume"
  retrievedAt: string
  sources?: Job[]
  portalOrder?: number
  disputed?: string[]
}

type Row = Record<string, unknown>
type Source = Omit<Job, "id"> & { id: string | null }
const object = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const field = (value: unknown) =>
  typeof value === "string" &&
  value.length <= 512 &&
  !/[\u0000-\u001f\u007f]|https?:\/\//i.test(value)
    ? value.trim() || null
    : null

const textRow = (block: string) => {
  const [heading, ...lines] = block.trim().split(/\r?\n/)
  const title = heading.match(/^\d+\.\s+\*\*(.+?)\*\*(?: at (.+))?$/)
  const row: Row = { title: title?.[1], company: title?.[2] }
  for (const column of lines.flatMap((line) =>
    line.split(/\|(?=\s*(?:required )?[a-z]+:)/i),
  )) {
    const match = column
      .trim()
      .match(
        /^(Mode|Location|Salary|Experience|Skills|Required skills|(?:Required )?Qualifications|Apply):\s*(.+)$/i,
      )
    if (!match) continue
    const key = match[1].toLowerCase().replace(" ", "_")
    // Preserve a malformed explicit field across reconciliation. A missing
    // field alone can safely be filled in from the other search.
    row[key] =
      key === "salary" && key in row && row[key] !== match[2] ? "" : match[2]
  }
  return row
}

const malformed = (): never => {
  throw Error("Malformed job results")
}

const structuredRows = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value
  if (!object(value) || value.isError || value.error) return malformed()
  const rows = value.jobs ?? value.results
  return Array.isArray(rows) ? rows : malformed()
}

const textRows = (input: string): unknown[] => {
  const text = input.trim()
  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      return structuredRows(JSON.parse(text))
    } catch {
      return malformed()
    }
  }
  if (/^No (?:active )?jobs found(?: matching "[^"\r\n]+")?[.]?$/i.test(text))
    return []
  const blocks = text
    .split(/(?=^\d+\.\s+)/m)
    .filter((block) => /^\d+\./.test(block))
  return blocks.length ? blocks.map(textRow) : malformed()
}

const rowsFrom = (raw: unknown): unknown[] => {
  if (typeof raw === "string") return textRows(raw)
  if (!object(raw)) return structuredRows(raw)
  if (raw.isError || raw.error) return malformed()
  if (raw.structuredContent != null)
    return structuredRows(raw.structuredContent)
  if (!Array.isArray(raw.content)) return structuredRows(raw)
  if (!raw.content.length) return malformed()
  return raw.content.flatMap((item) =>
    object(item) && item.type === "text" && typeof item.text === "string"
      ? textRows(item.text)
      : malformed(),
  )
}

// A third duplicate must not silently restore a disputed value.
const comparable = (value: unknown) =>
  JSON.stringify(Array.isArray(value) ? [...value].sort() : value)

const agreed = <T>(values: (T | null)[]) => {
  const known = values.filter((value) => value !== null)
  const first = known[0]
  return first &&
    known.every((value) => comparable(first) === comparable(value))
    ? first
    : null
}

const merge = (copies: Job[]): Job => ({
  ...copies[0],
  company: agreed(copies.map((job) => job.company)),
  experience: agreed(copies.map((job) => job.experience)),
  location: agreed(copies.map((job) => job.location)),
  mode: agreed(copies.map((job) => job.mode)),
  ...(copies.some((job) => job.salary !== undefined) && {
    salary: copies.some((job) => job.salary === null)
      ? null
      : agreed(copies.map((job) => job.salary ?? null)),
  }),
  skills: agreed(copies.map((job) => job.skills)),
  requiredSkills: agreed(copies.map((job) => job.requiredSkills ?? null)),
  qualifications: agreed(copies.map((job) => job.qualifications ?? null)),
})

const list = (value: unknown, required = false) => {
  const items = Array.isArray(value) ? value : field(value)?.split(",")
  if (!items?.length) return null
  const valid = items.map(field).filter((entry): entry is string => !!entry)
  if (required && valid.length !== items.length) return null
  return valid.length ? [...new Set(valid)] : null
}

const specified = (value: unknown) =>
  value != null && !(Array.isArray(value) && !value.length)

const skillFields = (row: Row) => {
  const explicit = row.requiredSkills ?? row.required_skills
  const required = specified(explicit) ? list(explicit, true) : []
  const skills: string[] = []
  for (const tag of list(row.skills) ?? []) {
    const marked = tag.match(
      /^(.+?)\s*[(\[]\s*(?:required|mandatory|must[- ]have)\s*[)\]]$/i,
    )
    if (marked) required?.push(marked[1].trim())
    else skills.push(tag)
  }
  // Malformed explicit requirements stay unresolved even with valid tags.
  return {
    skills: skills.length ? skills : null,
    ...(required === null || required.length
      ? { requiredSkills: required && [...new Set(required)] }
      : {}),
  }
}

export const readListings = (
  raw: unknown,
  method: Job["method"],
  retrievedAt: string,
) => {
  const rows = rowsFrom(raw)
  const listings: Source[] = []
  for (const row of rows) {
    if (!object(row)) continue
    const title = field(row.title ?? row.jobTitle ?? row.job_title)
    const url =
      row.url ??
      row.applyUrl ??
      row.apply_url ??
      row.jobUrl ??
      row.job_url ??
      row.apply
    if (!title || typeof url !== "string" || !isPortalLink(url)) continue
    const portalId = row.id ?? row.jobId ?? row.job_id
    const id = Number.isSafeInteger(portalId)
      ? String(portalId)
      : field(portalId)
    const degrees =
      row.requiredQualifications ??
      row.required_qualifications ??
      row.qualifications
    listings.push({
      title,
      url,
      id,
      method,
      retrievedAt,
      company: field(row.company ?? row.companyName ?? row.company_name),
      ...skillFields(row),
      ...(specified(degrees) && { qualifications: list(degrees, true) }),
      mode: field(row.mode ?? row.workMode ?? row.work_mode),
      ...(specified(row.salary) && { salary: field(row.salary) }),
      location: field(row.location),
      experience: field(row.experience),
    })
  }
  if (rows.length && !listings.length) return malformed()
  return { listings, rejected: rows.length - listings.length }
}

export const normalizeJobs = (
  raw: unknown,
  method: Job["method"],
  retrievedAt: string,
) => {
  const { listings, rejected } = readListings(raw, method, retrievedAt)
  const result = reconcileJobs(listings, false)
  if (listings.length && !result.jobs.length) return malformed()
  return { jobs: result.jobs, rejected: rejected + result.rejected }
}

// Reconcile originals together, never already merged fields. Otherwise an
// earlier dispute would look indistinguishable from a missing value.
export const reconcileJobs = (listings: Source[], keepSources = true) => {
  const ids = new Map<string, string | null>()
  for (const job of listings) {
    if (!job.id) continue
    const existing = ids.get(job.url)
    ids.set(
      job.url,
      existing === undefined || existing === job.id ? job.id : null,
    )
  }
  // Prefer explicit requisitions. A text listing may instead match an
  // unambiguous original URL, or carry its portal ID only in its path.
  const fallback = (url: string) => {
    const slug = new URL(url).pathname.split("/")[2]
    // A query or fragment can distinguish requisitions. Preserve it verbatim.
    return keepSources && url !== "https://alumnx.com/jobs/" + slug ? url : slug
  }
  const identified = listings.map((job) => ({
    ...job,
    id: job.id ?? ids.get(job.url) ?? fallback(job.url),
  }))
  const grouped = Map.groupBy(identified, (job) => job.id)
  const jobs: Job[] = []
  let rejected = 0
  for (const [id, copies] of grouped) {
    const path = new URL(copies[0].url).pathname
    const titleConflict = copies.some((job) => job.title !== copies[0].title)
    if (
      (!keepSources && titleConflict) ||
      copies.some((job) => new URL(job.url).pathname !== path)
    ) {
      rejected += copies.length
      continue
    }
    const job = copies.length === 1 ? copies[0] : merge(copies)
    if (!keepSources) {
      jobs.push(job)
      continue
    }
    const fields = [
      "company",
      "experience",
      "location",
      "mode",
      "salary",
      "skills",
      "requiredSkills",
      "qualifications",
    ] as const
    const disputed: string[] = fields.filter(
      (key) =>
        (job[key] == null && copies.some((copy) => copy[key] != null)) ||
        ((key === "requiredSkills" || key === "qualifications") &&
          copies.some((copy) => copy[key] === null)),
    )
    if (titleConflict) disputed.push("title")
    const portalOrder = Math.min(
      ...copies.map((copy) => copy.portalOrder ?? jobs.length),
    )
    jobs.push({ ...job, id, sources: copies, disputed, portalOrder })
  }
  return { jobs, rejected }
}
