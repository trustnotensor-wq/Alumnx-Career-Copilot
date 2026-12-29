import { timetable } from "@/server/knowledge/timetable"
import { projectFollowUp, topicEvidence } from "@/server/knowledge/topics"
import { contextual } from "@/server/knowledge/contextual"
import type { Pool } from "pg"

type Match = {
  status: "found" | "missing" | "conflict" | "clarify"
  ids: string[]
  question?: string
  scoped?: boolean
}
type Search = {
  terms: string
  heading?: string
  lesson?: boolean
  exact?: RegExp
  unique?: boolean
  plans?: RegExp[]
  comparison?: boolean
  question?: string
}
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']s\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    // Normalize conversational framing, retaining dates, names and qualifiers.
    .replace(/^(?:hi|hey|hello)(?: there)? /, "")
    .replace(
      /\b(?:you guys|could you|would you|can you|could i|would i|can i|i d like to know|i want to know|i have to)\b/g,
      " ",
    )
    .replace(/\b(?:lang graph|lang chain)\b/g, (term) => term.replace(" ", ""))
    .replace(/\b(?:wraps? up|concludes?|finishes?)\b/g, "end")
    .replace(/\b(?:kicks? off|commences?)\b/g, "start")
    .replace(/\bvector embedding\b/g, "vector embeddings")
    .replace(/\b(?:standard|placement support|mentorship) one\b/g, (term) =>
      term.slice(0, -4),
    )
    .replace(/\s+/g, " ")
    .trim()
const keywords = (text: string) =>
  text
    .replace(
      /\b(a|an|the|and|about|where|what|why|which|when|who|is|are|it|will|do|does|did|i|we|they|my|their|you|your|me|please|can|tell|show|give|to|on|at|for|of|from|in|with|there|alumnx|labs|ai|fde|accelerator|program|course)\b/g,
      " ",
    )
    .trim()
const lesson =
  /\b(weeks?|lesson|curriculum|teach(?:es|ing)?|taught|cover(?:s|ed|ing)?|learn|langgraph|mcp|rag|langchain|model context protocol)\b/
const plan = (text: string) =>
  text.match(/\b(mentorship|placement|standard)\b/g)?.at(-1)
const fee = /\b(costs?|fees?|price|pricing|charges?|tuition|how much|pay)\b/
const priceSearch = (text: string, previous: string): Search => {
  const extra = keywords(text)
    .replace(
      /\b(?:(?:pre|before|excluding|including) (?:tax|gst)|(?:gst|tax) rate|its)\b/g,
      "",
    )
    .replace(
      /\b(how|much|that|costs?|fees?|price|pricing|charges?|tuition|pay|plan|track|package|tier|amount|would|sessions?|standard|personalised|personalized|mentorship|placement|support|gst|including|include|inclusive|total|per|participant|option|plus)\b/g,
      "",
    )
    .trim()
  // Never fall back to a fee row from a different plan when an unknown
  // qualifier happens to occur in its description.
  if (extra) return { terms: "" }
  const switched =
    /\baccelerator\b/.test(text) && plan(previous) === "mentorship"
  const target = plan(text) || switched ? text : previous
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
  // Match prerequisite wording without inferring admission. Keep unfamiliar
  // technologies, qualifications and numbers as mandatory evidence terms.
  if (
    /\baccelerator\b/.test(text) &&
    /\b(?:coding|code|programming|worked on ai|ai experience)\b/.test(text) &&
    /\b(?:join|eligib\w*|prerequisit\w*|require\w*|need\w*|have to|rule me out|without|prior)\b/.test(
      text,
    )
  ) {
    const detail = words.replace(
      /\b(?:code|coding|programming|comfortable|know|ve|but|never|worked|experience|would|that|rule|out|join|eligible|eligibility|prerequisites?|requires?|required|need|needed|have|without|prior|no)\b/g,
      " ",
    )
    const coding = /\b(?:code|coding|programming)\b/.test(text)
    return {
      terms: (coding ? "programming " : "experience ") + detail,
      heading: "3[.]1",
      exact: /prior ai experience/i,
      unique: true,
    }
  }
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
  if (
    /\b(founder|vijender|ceo)\b/.test(words) &&
    /\b(study|education|college|university|degrees?)\b/.test(words)
  )
    return {
      terms:
        "b.tech " +
        words.replace(
          /\b(study|education|college|university|degrees?|his|her|attend|go|founder|ceo|background)\b/g,
          "",
        ),
      heading: "^2[.]",
    }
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
          /\b(support|contact|email|phone|office|address|website|located|location|based|number|reach|details|company|city|how|by|via)\b/g,
          "",
        ),
      heading: "Contact",
    }
  }
}

const schedule = (text: string, previous: string): Search | undefined => {
  const words = keywords(text)
  if (
    /\b(cohort|batch|duration|start|starts|begins?|ends?|finish|dates?|how long|how many weeks|timings?|schedule|live sessions)\b/.test(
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
  // Feature comparisons need the Yes/No row plus its original plan headings.
  // Keep unfamiliar benefits in the search instead of assuming inclusion.
  if (
    /\b(?:standard|placement support|both plans|cheaper|(?:lower|higher) priced|more expensive)\b/.test(
      text,
    ) &&
    /\b(?:include[ds]?|included|features?|benefits?|compare|difference|comes? with)\b/.test(
      text,
    ) &&
    !fee.test(text) &&
    !/\b(?:refund|discount|salary|guarantee|mentorship)\w*/.test(text)
  ) {
    const detail = keywords(text)
      .replace(
        /\b(?:standard|placement support|plans?|tracks?|packages?|include[ds]?|features?|benefits?|compare|difference|between|come[sd]?|besides classes|else)\b/g,
        " ",
      )
      .replace(
        /\b(?:also|both|cheaper|(?:lower|higher) priced|more expensive)\b/g,
        " ",
      )
      .trim()
    return {
      terms: "standard " + detail,
      heading: "3[.]1 .* › The two plans$",
      comparison: true,
    }
  }
  if (
    /\b(roles?|land|say|alumni|alumnus|outcome|stories|story|placed|placement|job|work)\b/.test(
      text,
    ) &&
    !fee.test(text) &&
    !/\b(guarantee|support|plan|standard)\b/.test(text)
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
        /\b(weeks?|lessons?|curriculum|teach(?:es|ing)?|taught|cover(?:s|ed|ing)?|learn|topic|topics|studied|study|part|included|include|includes|during|syllabus|classes|class)\b/g,
        " ",
      )
      .trim()
    return { terms: skill, lesson: true }
  }
  return (
    schedule(text, previous) ?? organization(text) ?? { terms: keywords(text) }
  )
}

const lookup = async (
  pool: Pick<Pool, "query">,
  revision: string,
  text: string,
  recent: string[],
): Promise<Match> => {
  const { terms, heading, lesson, exact, unique, question, plans, comparison } =
    searchFor(plain(text), recent.map(plain))
  if (question) return { status: "clarify", question, ids: [] }
  if (!terms.trim()) return { status: "missing", ids: [] }
  // A calendar day in a curriculum excerpt is not a week identifier.
  const weekNumber = plain(text).match(/\bweek (\d+)\b/)?.[1]
  if (weekNumber && (Number(weekNumber) < 1 || Number(weekNumber) > 99))
    return { status: "missing", ids: [] }
  const rows = (
    await pool.query<{ id: string; body: string; week: number | null }>(
      `
    SELECT id,body,week FROM kb_sections,
      plainto_tsquery('simple',$2) terms
    WHERE revision=$1 AND heading ~* $3 AND (NOT $4 OR week IS NOT NULL)
      AND ($5::int IS NULL OR week=$5)
      AND to_tsvector('simple',heading || ' ' || body) @@ terms
    ORDER BY ts_rank_cd(to_tsvector('simple',body),terms) DESC,id
    LIMIT 12`,
      [revision, terms, heading ?? "", !!lesson, weekNumber ?? null],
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
    return { status: "found", ids }
  }
  if (unique && new Set(rows.map((row) => row.body)).size > 1)
    return { status: "conflict", ids: [] }
  if (!rows.length) return { status: "missing", ids: [] }
  return {
    status: "found",
    ids: comparison ? rows.map((row) => row.id) : [rows[0].id],
  }
}

// Split only independent questions. Keep joined skills, date ranges and
// plan comparisons intact so their qualifiers stay attached. All parts must
// resolve within the pinned revision before returning any supporting evidence.
export const retrieve = async (
  pool: Pick<Pool, "query">,
  revision: string,
  text: string,
  recent: string[],
  proposedId?: string,
): Promise<Match> => {
  const scheduleIds = await timetable(
    pool,
    revision,
    plain(text),
    plain(recent.at(-1) ?? ""),
  )
  if (scheduleIds.length && (!proposedId || scheduleIds.includes(proposedId)))
    return { status: "found", ids: scheduleIds }
  const clauses = text
    .split(
      /(?:\b(?:and|also|plus)\s+|[?;]\s*)(?=(?:what|which|how|when|who|where|can|do|does|is|are)\b)/i,
    )
    .map((part) => part.trim())
    .filter(Boolean)
  if (clauses.length > 3)
    return {
      status: "clarify",
      ids: [],
      question: "Could you ask up to three questions at a time?",
    }
  const ids = new Set<string>()
  const context = recent.slice(-3)
  for (const clause of clauses) {
    // A number in a section heading (e.g. 3.1) is not evidence of years
    // of experience. Require an explicit range for career-stage advice.
    const normalized = plain(clause)
    const project = await projectFollowUp(
      pool,
      revision,
      normalized,
      plain(context.at(-1) ?? ""),
    )
    if (project !== undefined) {
      if (!project) return { status: "missing", ids: [], scoped: true }
      ids.add(project)
      context.push(clause)
      continue
    }
    if (
      /\b(?:early career|mid career|senior engineers?)\b/.test(normalized) &&
      /\byears?\b/.test(normalized) &&
      !/\b(?:program|accelerator|mentorship)\b/.test(normalized)
    ) {
      const hit = await topicEvidence(
        pool,
        revision,
        normalized,
        plain(context.at(-1) ?? ""),
      )
      if (!hit) return { status: "missing", ids: [] }
      ids.add(hit)
      context.push(clause)
      continue
    }
    const result = await lookup(pool, revision, clause, context)
    if (result.status === "missing") {
      const alternative = await contextual(
        pool,
        revision,
        plain(clause),
        plain(context.at(-1) ?? ""),
      )
      const id =
        alternative ??
        (await topicEvidence(
          pool,
          revision,
          plain(clause),
          plain(context.at(-1) ?? ""),
        ))
      if (!id) return result
      ids.add(id)
    } else if (result.status !== "found") return result
    for (const id of result.ids) ids.add(id)
    context.push(clause)
  }
  if (!ids.size || (proposedId !== undefined && !ids.has(proposedId)))
    return { status: "missing", ids: [] }
  return { status: "found", ids: [...ids] }
}
