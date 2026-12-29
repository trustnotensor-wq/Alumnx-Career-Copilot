import type { Pool } from "pg"

// A bare follow-up names another topic. Matching only the preceding
// technology would silently answer the wrong question.
export const lessonFollowUp = (text: string, previous: string) =>
  /^(?:and|what about|how about) [\p{L}\p{N}+#.-]+(?: [\p{L}\p{N}+#.-]+){0,3}[!?]*$/iu.test(
    text.trim(),
  ) &&
  /\b(?:which week|what week|teach(?:es)?|curriculum|taught|langgraph|langchain|mcp|rag)\b/i.test(
    previous,
  ) &&
  !/\b(?:job|jobs|role|roles|openings?|vacancies|search|find|filter|shortlist)\b/i.test(
    previous + " " + text,
  )

// Describing a profession is distinct from asking for a current vacancy.
export const roleDefinition = (text: string) =>
  !/\b(?:accelerator|program|course|lesson|curriculum|week|jobs?|openings?|vacancies)\b/i.test(
    text,
  ) &&
  /\b(?:fde|forward deployed engineer)\b/i.test(text) &&
  /\b(?:what (?:is|does)|describe|define|meaning of|responsibilities of|explain (?:the )?role)\b/i.test(
    text,
  )

// Retry a lexical miss using morphology, not a lower match threshold.
// Keep every subject term. Names, numbers and unsupported qualifiers must
// occur together in a single source section. Never widen price or policy queries.
export const contextual = async (
  pool: Pick<Pool, "query">,
  revision: string,
  text: string,
  previous: string,
) => {
  if (
    /\b(?:salary|guarantee\w*|refund\w*|discount\w*|charges?|costs?|tuition|pay|fees?|how much|price|pricey|pricing|placement|personal|eligibility|valuation|minimum|maximum|percent\w*)\b/.test(
      text,
    )
  )
    return
  text = text
    .replace(/\b(?:one|1) week (?:earlier|before)\b/g, "previous week")
    .replace(/\b(?:one|1) week (?:later|after)\b/g, "next week")
  // English text search drops negation and ordering prepositions. A match
  // on two names alone cannot establish a negative or chronological claim.
  if (/\b(?:not|without|never|after|neither|except)\b/.test(text)) return
  const before = text.match(/\bbefore (\w+)\b/)?.[1]
  if (before && !before.endsWith("ing")) return
  const priorWeek = previous.match(/\bweek (\d+)\b/)
  const offset = text.match(/\b(next|following|previous|prior) week\b/)
  if (
    offset &&
    (!priorWeek || (previous.match(/\bweek \d+\b/g)?.length ?? 0) > 1)
  )
    return
  const specified = text.match(/\bweek (\d+)\b/)?.[1]
  const week = offset
    ? Number(priorWeek![1]) + (/next|following/.test(offset[1]) ? 1 : -1)
    : specified
      ? Number(specified)
      : null
  if (week !== null && (week < 1 || week > 99)) return
  const topic = text
    .replace(
      /\b(?:what|when|where|why|who|which|how|long|many|can|does|do|did|have|has|will|would|our|us|it|me|their|you|that|a|an|the|and|for|on|of|to|my|in|as|i|is|are|at|with|we|from|about|by|please|tell|give|alumnx|labs|ai|fde|accelerator|during)\b/g,
      " ",
    )
    .replace(/\b(?:next|following|previous|prior) week\b|\bweek \d+\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()

  let terms = topic
  let heading = ""
  let lessons = false
  if (roleDefinition(text)) {
    heading = "4[.]2"
    terms =
      "customer " +
      topic.replace(
        /\b(?:role|responsibilities|forward deployed engineer|explain|meaning|describe|define|according|workflows?|site)\b/g,
        "",
      )
  } else if (/\b(?:workshops?|training)\b/.test(topic)) {
    terms = topic
      .replace(/\b(?:office|premises)\b/g, "onsite")
      .replace(/\b(?:run|organize|provide|host|offer)\b/g, "")
  } else if (/\b(?:vijender|founder|ceo)\b/.test(topic)) {
    heading = "^2[.]"
    terms = topic.replace(
      /\b(?:firm|companies|company|teams?|work|worked|before|founder|ceo)\b/g,
      "",
    )
  } else if (
    /\b(?:alumni|alumnus|success stor\w*|hired|employer)\b/.test(topic)
  ) {
    heading = "5[.]6"
    terms = topic.replace(
      /\b(?:success|stories|story|hired|company|alumni|alumnus|employer|works?|joined|job|landed|role|got|now)\b/g,
      "",
    )
  } else if (/\b(?:full time|working|studying)\b/.test(topic)) {
    terms = topic.replace(
      /\b(?:recommend\w*|study\w*|alongside|job|while)\b/g,
      "",
    )
  } else if (
    /\b(?:support|debugging|doubts|weekday|class|classes|interview prep|assessment)\b/.test(
      topic,
    )
  ) {
    heading =
      /\bmentorship\b/.test(text) ||
      (!/accelerator/.test(text) && /mentorship/.test(previous))
        ? "3[.]2"
        : "3[.]1"
    terms = topic
      .replace(
        /\b(?:set aside|hours?|timings?|time|get|help|weekday|classes|class)\b/g,
        "",
      )
      .replace(/\b(?:designed|intended|suited)\b/g, "")
    if (
      /\b(?:weekday|classes|class)\b/.test(topic) &&
      !/\b(?:interview|assessment|debugging|doubts)\b/.test(topic)
    )
      terms += " live session"
  } else if (
    /\b(?:weeks?|curriculum|teach\w*|taught|lessons?|topic|project|capstone|build)\b/.test(
      text,
    )
  ) {
    if (/mentorship/.test(text)) return
    heading = "3[.]1"
    lessons = !!week || /\b(?:week|lesson|curriculum)\b/.test(text)
    terms = topic
      .replace(
        /\b(?:weeks?|was|curriculum|themes?|deal|deals|teaches|teach|taught|discuss\w*|topics?|cover(?:s|ed)?|called|named|lessons?)\b/g,
        "",
      )
      .replace(/\bbuild\b/g, "project")
  } else return

  terms = terms.trim()
  if (!terms && !week) return
  const rows = await pool.query<{ id: string; body: string }>(
    `
    SELECT id,body FROM kb_sections, plainto_tsquery('english',$2) q
    WHERE revision=$1 AND heading ~* $3
      AND (NOT $4 OR week IS NOT NULL) AND ($5::int IS NULL OR week=$5)
      AND ($2='' OR to_tsvector('english',heading||' '||body) @@ q)
    ORDER BY ts_rank_cd(to_tsvector('english',body),q) DESC,id LIMIT 1`,
    [revision, terms, heading, lessons, week],
  )
  const hit = rows.rows[0]
  if (
    before &&
    hit &&
    !new RegExp(
      "\\b(?:to|before|then) " + RegExp.escape(before) + "\\b",
      "i",
    ).test(hit.body)
  )
    return
  return hit?.id
}
