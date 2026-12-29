import type { Pool } from "pg"

type Match = {
  status: "found" | "missing" | "conflict" | "clarify"
  ids: string[]
  question?: string
}
type Search = {
  terms: string
  heading?: string
  lesson?: boolean
  exact?: RegExp
  unique?: boolean
  plans?: RegExp[]
  question?: string
}
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']s\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
const keywords = (text: string) =>
  text
    .replace(
      /\b(a|an|the|and|about|where|what|why|which|when|who|is|are|it|will|do|does|did|i|we|they|my|their|you|your|me|please|can|tell|show|give|to|on|at|for|of|from|in|with|there|alumnx|labs|ai|fde|accelerator|program|course)\b/g,
      " ",
    )
    .trim()
const lesson =
  /\b(weeks?|lesson|curriculum|teach(?:es)?|taught|cover|covers|covered|learn|langgraph|mcp|rag|langchain|model context protocol)\b/
const plan = (text: string) =>
  text.match(/\b(mentorship|placement|standard)\b/g)?.at(-1)
const fee = /\b(costs?|fees?|price|pricing|charge|tuition|how much|pay)\b/
const priceSearch = (text: string, previous: string): Search => {
  const extra = keywords(text)
    .replace(
      /\b(how|much|that|costs?|fees?|price|pricing|charge|tuition|pay|plan|standard|personalised|personalized|mentorship|placement|support|gst|including|include|inclusive|total|per|participant|option|plus)\b/g,
      "",
    )
    .trim()
  if (extra) return { terms: "fee " + extra, heading: "^3[.]" }
  const target = plan(text) ? text : previous
  const plans = [
    [/\bplacement\b/, /with placement support/i],
    [/\bstandard\b/, /accelerator .?standard/i],
    [/\bmentorship\b/, /mentorship/i],
  ]
    .filter(([name]) => name.test(target))
    .map(([, pattern]) => pattern)
  if (!plans.length)
    return {
      terms: "",
      question:
        "Which fee do you mean — Standard, Placement Support or Personalised AI Mentorship?",
    }
  return { terms: "fee", heading: "^3[.]", plans }
}
// Only remove words that introduce a fact. Extra qualifiers must still match
// the excerpt, so e.g. a cancellation fee cannot fall back to standard tuition.
const organization = (text: string): Search | undefined => {
  const words = keywords(text)
  if (
    (!words ||
      /\b(eligible|eligibility|prerequisites?|experience)\b/.test(words)) &&
    /\baccelerator\b/.test(text)
  )
    return {
      terms:
        "experience " +
        words.replace(
          /\b(eligible|eligibility|prerequisites?|need|needed)\b/g,
          "",
        ),
      heading: "3[.]1",
      exact: /prior ai experience/i,
    }
  if (
    /\b(programs|courses|offerings)\b/.test(text) &&
    !words
      .replace(/\b(programs|courses|offer|run|available|offerings)\b/g, "")
      .trim()
  )
    return { terms: "offerings", heading: "^3[.]" }
  if (!words && /\balumnx\b/.test(text))
    return { terms: "founded", heading: "^1[.]" }
  if (/\b(b ?tech|mba)\b/.test(words))
    return {
      terms: words
        .replace(/\b(his|her|earn|complete|obtain|study|founder)\b/g, "")
        .replace(/\bb ?tech\b/g, "b.tech"),
      heading: "^2[.]",
    }
  if (/\b(founder|founded|started)\b/.test(text)) {
    const detail = words.replace(
      /\b(founder|founded|started|name|by|was|company)\b/g,
      "",
    )
    if (/\bwhen\b/.test(text))
      return { terms: "found " + detail, heading: "^2[.]" }
    return { terms: "founded " + detail, heading: "^1[.]", unique: true }
  }
  if (/\bceo\b/.test(text))
    return { terms: words.replace(/\bname\b/g, ""), heading: "^2[.]" }
  if (
    /\b(email|phone|office|address|website|located|location|based)\b/.test(text)
  ) {
    const field = text.match(/\b(email|phone|website)\b/)?.[0] ?? "office"
    return {
      terms:
        field +
        " " +
        words.replace(
          /\b(support|contact|email|phone|office|address|website|located|location|based|number|reach|details|company)\b/g,
          "",
        ),
      heading: "Contact",
    }
  }
}

const schedule = (text: string, previous: string): Search | undefined => {
  const words = keywords(text)
  if (
    /\b(cohort|batch|duration|start|starts|dates?|how long|how many weeks|timings?|schedule|live sessions)\b/.test(
      text,
    ) &&
    !/\b(teach|cover|lesson|hunt|deadline|workshop|project)\b/.test(text)
  ) {
    const mentor =
      /\bmentorship\b/.test(text) ||
      (!/\baccelerator\b/.test(text) && plan(previous) === "mentorship")
    const detail = words.replace(
      /\b(how|many|long|cohort|batch|duration|start|starts|end|ends|finish|begin|begins|run|runs|last|take|dates?|weeks?|timings?|schedule|live|sessions?|time|next|current|standard|placement|support|plan|this)\b/g,
      "",
    )
    if (mentor) {
      if (
        /\b(seats|size|big|capacity|leaders|people|participants|spots)\b/.test(
          text,
        )
      )
        return {
          terms:
            "leaders cohort " +
            detail.replace(
              /\b(mentorship|personalised|personalized|seats|size|big|capacity|leaders|people|participants|spots|each|attend|can|per|join|available)\b/g,
              "",
            ),
          heading: "3[.]2",
        }
      return { terms: words, heading: "3[.]2" }
    }
    return {
      terms: "live weeks " + detail,
      heading: "3[.]1",
      exact: /\d+ [a-z]+ to \d+ [a-z]+ \d{4}/i,
      unique: true,
    }
  }
}

const searchFor = (text: string, recent: string[]): Search => {
  const previous = recent.at(-1) ?? ""
  if (
    /\b(roles?|land|say|alumni|alumnus|outcome|stories|story|placed|placement|job|work)\b/.test(
      text,
    ) &&
    !/\b(guarantee|support|plan|standard|fee|cost)\b/.test(text)
  ) {
    const person = keywords(text)
      .replace(
        /\b(roles?|land|say|alumni|alumnus|outcome|stories|story|placed|placement|job|work|get|got|success|share|join|achieve|company|now|example|one|end|up)\b/g,
        " ",
      )
      .trim()
    return { terms: person || "alumni", heading: "5[.]6" }
  }
  if (
    (fee.test(text) && !/\b(how many|how much time)\b/.test(text)) ||
    (plan(text) &&
      fee.test(previous) &&
      /^(and|what about|how about|standard|placement|personalised|mentorship)\b/.test(
        text,
      ))
  )
    return priceSearch(text, previous)
  if (
    (lesson.test(text) && !/\b(how many weeks|cohort|duration)\b/.test(text)) ||
    (/^(and|what about) /.test(text) && lesson.test(previous))
  ) {
    const skill = keywords(text)
      .replace(
        /\b(weeks?|lessons?|curriculum|teach(?:es)?|taught|cover|covers|covered|learn|topic|topics|studied|study|part|included|include|includes|during)\b/g,
        " ",
      )
      .trim()
    return { terms: skill, lesson: true }
  }
  return (
    schedule(text, previous) ?? organization(text) ?? { terms: keywords(text) }
  )
}

export const retrieve = async (
  pool: Pick<Pool, "query">,
  revision: string,
  text: string,
  recent: string[],
  proposedId?: string,
): Promise<Match> => {
  const { terms, heading, lesson, exact, unique, question, plans } = searchFor(
    plain(text),
    recent.map(plain),
  )
  if (question) return { status: "clarify", question, ids: [] }
  const rows = (
    await pool.query<{ id: string; body: string; week: number | null }>(
      `
    SELECT id,body,week FROM kb_sections,
      plainto_tsquery('simple',$2) terms
    WHERE revision=$1 AND heading ~* $3 AND (NOT $4 OR week IS NOT NULL)
      AND to_tsvector('simple',heading || ' ' || body) @@ terms
    ORDER BY ts_rank_cd(to_tsvector('simple',body),terms) DESC,id
    LIMIT 12`,
      [revision, terms, heading ?? "", !!lesson],
    )
  ).rows.filter((row) => !exact || exact.test(row.body))
  if (plans) {
    const ids: string[] = []
    for (const pattern of plans) {
      const options = rows.filter((row) => pattern.test(row.body))
      if (!options.length) return { status: "missing", ids: [] }
      if (new Set(options.map((row) => row.body)).size > 1)
        return { status: "conflict", ids: [] }
      ids.push(options[0].id)
    }
    if (proposedId !== undefined && !ids.includes(proposedId))
      return { status: "missing", ids: [] }
    return { status: "found", ids }
  }
  if (unique && new Set(rows.map((row) => row.body)).size > 1)
    return { status: "conflict", ids: [] }
  if (!rows.length || (proposedId !== undefined && proposedId !== rows[0].id))
    return { status: "missing", ids: [] }
  return { status: "found", ids: [rows[0].id] }
}
