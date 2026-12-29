import { containsPrivateContact } from "@/server/jobs/contact"
import { cityName } from "@/server/jobs/constraints"
import { salaryFloor } from "@/server/jobs/salary"

export type RoleQuery = {
  salary?: number | null
  preferredCity?: string
  preferredMode?: string
  keyword: string
  city: string | null
  mode: "remote" | "office" | "hybrid" | null
}

const workMode = /\b(remote|hybrid|on[- ]?site|office)\b/i
const phrase = (value: string) => value.replace(/\s+/g, " ").trim()

// Keep the same canonical separator as saved preference edits. Do not turn
// "Python or Java" or "Mumbai or remote" into an unrequested hard filter.
export const cityOptions = (place: string) => {
  const names = new Map<string, string>()
  for (const entry of place.split(/\bor\b/i)) {
    const city = entry.trim()
    if (
      !/^\p{L}[\p{L} -]{0,46}\p{L}$/u.test(city) ||
      /\b(any|anywhere|either|and|not|except|only|without|for|in)\b/i.test(
        city,
      ) ||
      workMode.test(city)
    )
      return null
    if (!names.has(cityName(city))) names.set(cityName(city), city)
  }
  return [...names.values()].join(" or ")
}

// A salary clause is local only. Reject unparsed pay language instead of
// forwarding either the amount or a partial search to the portal.
export const mentionsSalary = (text: string) =>
  /[₹$€£]|\b(?:salary|paying|compensation|ctc|INR|USD|L\.?P\.?A|lakhs?|lacs?|at least|per annum|annual(?:ly)?|take[- ]home|(?:fixed|base|gross|net) pay)\b|\b(?:pay|paid)\s+(?:of\s+)?\d|\d\s*(?:L\.?P\.?A|lakhs?|lacs?|k|L)\b/i.test(
    text,
  )

export const salaryPrompt =
  "Which role and minimum annual salary in INR should I use? Try “Find Data Analyst jobs paying at least 12 LPA”."

export const roleQuery = (text: string): RoleQuery | null => {
  if (text.length > 180 || /[\r\n@:_]/.test(text)) return null
  // Normalize before splitting filters, including "preferably" and "or".
  const normalized = text.replace(
    /\b(?:(?:fully|100%)\s+remote|work[- ]from[- ]home|wfh)\b/gi,
    "remote",
  )
  const clause = normalized
    .trim()
    .match(
      /^(.+?),?\s+(?:(?:(?:paying|with (?:a )?salary of) )?at least|(?:with (?:a )?)?minimum(?: salary(?: of)?)?) (.+?)[.!?]?$/i,
    )
  if (!clause) return parseTarget(normalized)
  const salary = salaryFloor(clause[2])
  const target = parseTarget(clause[1])
  return target && salary ? { ...target, salary } : null
}

const parseTarget = (text: string): RoleQuery | null => {
  if (
    mentionsSalary(text) ||
    containsPrivateContact(text) ||
    /\bor\s+(?:remote|hybrid|on[- ]?site|office)\b/i.test(text) ||
    /[\r\n@:_]|\d{5}|\b(my|email|phone|name|contact|resume|résumé|cv|call|not|except|exclude|without|salary|years?|https?|www)\b/i.test(
      text,
    )
  )
    return null
  const [target, preference, extra] = text.split(/,?\s+preferably\s+/i)
  if (
    extra !== undefined ||
    /\b(and|prefer|preferred|preferably|must|minimum|above|below|within|excluding)\b/i.test(
      target,
    )
  )
    return null
  if (preference !== undefined) {
    const query = parseTarget(target)
    if (!query) return null
    const place = preference.match(/^in ([\p{L} -]{2,48})[.!?]?$/iu)
    const preferredCity = place && cityOptions(place[1])
    if (preferredCity && !query.city) return { ...query, preferredCity }
    const mode = preference.match(/^(remote|hybrid|office)[.!?]?$/i)
    return mode && !query.mode
      ? { ...query, preferredMode: mode[1].toLowerCase() }
      : null
  }
  const requested = text.match(workMode)?.[1].toLowerCase()
  const mode = !requested
    ? null
    : requested === "remote" || requested === "hybrid"
      ? requested
      : "office"
  const clean = phrase(
    text
      .replace(/[?!.]+$/, "")
      .replace(/\b(?:on alumnx(?: jobs)?|for me)\b/gi, " ")
      .replace(workMode, " ")
      .replace(
        /\b(i['’]m|i am|looking for|can you|could you|show me|please|which|what|find|search|show|list|me|only|available|are|jobs?|roles?|openings?|positions?|vacancies|opportunities)\b/gi,
        " ",
      ),
  )
  if (
    (clean.match(/\bin\b/gi)?.length ?? 0) > 1 ||
    (clean.match(/\bfor\b/gi)?.length ?? 0) > 1
  )
    return null
  const [before, location] = clean.split(/\bin\b/i)
  const [place, after] = location?.split(/\bfor\b/i) ?? []
  const city = place ? cityOptions(place) : null
  const keyword = phrase(before + " " + (after ?? "")).replace(
    /^(?:for |as )?(?:an? |the )?/i,
    "",
  )
  if (
    !keyword ||
    keyword.length > 80 ||
    containsPrivateContact(keyword) ||
    keyword.split(" ").length > 6 ||
    !/^[\p{L}\d.+# &\/-]+$/u.test(keyword) ||
    !/\p{L}/u.test(keyword) ||
    /\b(for|as|a|an|the|who|is|hiring|anything|any|and|or|i|using|based|want|refresh)\b/i.test(
      keyword,
    ) ||
    workMode.test(keyword) ||
    (location !== undefined && !city)
  )
    return null
  return { keyword, city, mode }
}

export const resolveQuery = (text: string, previous: RoleQuery | null) => {
  if (/^refresh(?: (?:my )?(?:jobs|search|results))?[.!]?$/i.test(text.trim()))
    return previous &&
      !containsPrivateContact(previous.keyword) &&
      !mentionsSalary(previous.keyword)
      ? previous
      : null
  const query = roleQuery(text)
  if (!query) return null
  return {
    ...query,
    ...(previous?.salary && query.salary == null
      ? { salary: previous.salary }
      : {}),
    city: query.city ?? previous?.city ?? null,
    mode: query.mode ?? previous?.mode ?? null,
  }
}
