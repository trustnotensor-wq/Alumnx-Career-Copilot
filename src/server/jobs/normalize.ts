import { isPortalLink } from "@/server/jobs/portal-link"

export type Job = {
  id: string
  title: string
  company: string | null
  location: string | null
  experience: string | null
  mode: string | null
  skills: string[] | null
  url: string
  method: "search_jobs_by_keyword" | "search_jobs_by_resume"
  retrievedAt: string
}

type Row = Record<string, unknown>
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
    line.split(/\|(?=\s*[a-z]+:)/i),
  )) {
    const match = column
      .trim()
      .match(/^(Mode|Location|Experience|Skills|Apply):\s*(.+)$/i)
    if (match) row[match[1].toLowerCase()] = match[2]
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
const agreed = <T>(values: (T | null)[]) => {
  const known = values.filter((value) => value !== null)
  const first = known[0]
  return first &&
    known.every((value) => JSON.stringify(first) === JSON.stringify(value))
    ? first
    : null
}

const merge = (copies: Job[]): Job => ({
  ...copies[0],
  company: agreed(copies.map((job) => job.company)),
  experience: agreed(copies.map((job) => job.experience)),
  location: agreed(copies.map((job) => job.location)),
  mode: agreed(copies.map((job) => job.mode)),
  skills: agreed(copies.map((job) => job.skills)),
})

export const normalizeJobs = (
  raw: unknown,
  method: Job["method"],
  retrievedAt: string,
) => {
  const rows = rowsFrom(raw)
  const listings: Job[] = []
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
    const id =
      (Number.isSafeInteger(portalId) ? String(portalId) : field(portalId)) ??
      new URL(url).pathname.split("/")[2]
    const skills = (
      Array.isArray(row.skills)
        ? row.skills
        : (field(row.skills)?.split(",") ?? [])
    )
      .map(field)
      .filter((skill): skill is string => !!skill)
    listings.push({
      title,
      url,
      id,
      method,
      retrievedAt,
      company: field(row.company ?? row.companyName ?? row.company_name),
      skills: skills.length ? skills : null,
      mode: field(row.mode ?? row.workMode ?? row.work_mode),
      location: field(row.location),
      experience: field(row.experience),
    })
  }
  const grouped = Map.groupBy(listings, (job) => job.id)
  const jobs: Job[] = []
  let rejected = rows.length - listings.length
  for (const copies of grouped.values()) {
    const path = new URL(copies[0].url).pathname
    if (
      copies.some(
        (job) =>
          job.title !== copies[0].title || new URL(job.url).pathname !== path,
      )
    )
      rejected += copies.length
    else jobs.push(copies.length === 1 ? copies[0] : merge(copies))
  }
  if (rows.length && !jobs.length) return malformed()
  return { jobs, rejected }
}
