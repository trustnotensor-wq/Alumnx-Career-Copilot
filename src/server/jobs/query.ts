export type RoleQuery = {
  preferredCity?: string
  preferredMode?: string
  keyword: string
  city: string | null
  mode: "remote" | "office" | "hybrid" | null
}

const workMode = /\b(remote|hybrid|on[- ]?site|office)\b/i
const phrase = (value: string) => value.replace(/\s+/g, " ").trim()

export const roleQuery = (text: string): RoleQuery | null => {
  if (
    text.length > 180 ||
    /[\r\n@:_]|\d{5}|\b(my|email|phone|name|contact|resume|résumé|cv|call|or|not|except|exclude|without|salary|years?|https?|www)\b/i.test(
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
    const query = roleQuery(target)
    if (!query) return null
    const place = preference.match(/^in ([\p{L} -]{2,48})[.!?]?$/iu)
    if (place && !query.city && !workMode.test(place[1]))
      return { ...query, preferredCity: place[1] }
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
  const city = place?.trim() || null
  const keyword = phrase(before + " " + (after ?? "")).replace(
    /^(?:for |as )?(?:an? |the )?/i,
    "",
  )
  if (
    !keyword ||
    keyword.length > 80 ||
    keyword.split(" ").length > 6 ||
    !/^[\p{L}\d.+# &\/-]+$/u.test(keyword) ||
    !/\p{L}/u.test(keyword) ||
    /\b(for|as|a|an|the|who|is|hiring|anything|any|and|i|using|based|want|refresh)\b/i.test(
      keyword,
    ) ||
    workMode.test(keyword) ||
    (location !== undefined && (!city || !/^[\p{L} -]{2,48}$/u.test(city)))
  )
    return null
  return { keyword, city, mode }
}

export const resolveQuery = (text: string, previous: RoleQuery | null) => {
  if (/^refresh(?: (?:my )?(?:jobs|search|results))?[.!]?$/i.test(text.trim()))
    return previous
  const query = roleQuery(text)
  if (!query) return null
  return {
    ...query,
    city: query.city ?? previous?.city ?? null,
    mode: query.mode ?? previous?.mode ?? null,
  }
}
