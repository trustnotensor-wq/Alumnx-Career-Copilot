import type { Pool } from "pg"

// Last resort for descriptive questions outside the curriculum. Match all
// remaining concepts together. Never rank by a partial bag of keywords.
const concepts = (text: string) =>
  text
    .replace(
      /\b(?:what|how|where|when|who|which|why|does|do|my|can|i|we|would|should|will|the|a|an|to|it|that|this|is|are|on|of|and|according|about|me|tell|from|in|for|with|alumnx|labs|ai|fde|get|gets|getting into|read|recommend|explain|stay|receive|project|projects)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim()

// Bind a reference to exactly one reviewed project heading. A generic
// career-advice paragraph about "projects" cannot answer for that system.
export const projectFollowUp = async (
  pool: Pick<Pool, "query">,
  revision: string,
  text: string,
  previous: string,
) => {
  if (
    !/\b(?:project|case study)\b/.test(previous) ||
    !/\b(?:it|this|that|they|its)\b/.test(text) ||
    /\b(?:course|accelerator|alumnx|talent hunt|program|mentorship)\b/.test(
      text,
    )
  )
    return
  const subject = concepts(previous)
    .replace(/\b(?:please|describe|explain|case study|their|your)\b/g, "")
    .trim()
  const terms = concepts(text)
    .replace(
      /\b(?:they|its|use|system|solution|technology stack)\b/g,
      (word) => (word === "technology stack" ? "technology" : ""),
    )
    .trim()
  if (!subject || !terms) return
  // The language-specific path below checks for a named programming
  // language even when a source never uses the word "language".
  if (/^(?:programming )?language(?: written)?$/.test(terms)) return
  const { rows } = await pool.query<{
    heading: string
    id: string
    matches: boolean
  }>(
    `
    SELECT id,heading,to_tsvector('english',body) @@ facet AS matches
    FROM kb_sections,plainto_tsquery('english',$3) facet
    WHERE revision=$1 AND heading ~ '5[.][1-5] '
      AND to_tsvector('english',replace(heading,'PDFs','PDF')) @@ plainto_tsquery('english',replace($2,'pdfs','pdf'))
    ORDER BY ts_rank_cd(to_tsvector('english',body),facet) DESC,
      (body LIKE '%Technology |%') DESC,id LIMIT 32`,
    [revision, subject, terms],
  )
  if (!rows.length) return
  if (new Set(rows.map((row) => row.heading)).size !== 1) return null
  return rows.find((row) => row.matches)?.id ?? null
}

export const topicEvidence = async (
  pool: Pick<Pool, "query">,
  revision: string,
  text: string,
  previous: string,
) => {
  if (
    /\b(?:not|never|without|before|except|salary|refund\w*|guarantee\w*|discount\w*|placements?|price\w*|costs?|charges?|fees?|tuition|pay|how much|weeks?|lessons?|curriculum|mentorship|standard|course|teach\w*|cover\w*|minimum|maximum|deadline)\b/.test(
      text,
    )
  )
    return
  let terms = concepts(text)
  let scope = "^(1|4|5|6)[.]"
  // An interview checklist that names two technologies cannot explain
  // their difference. Require a sentence about each in the same paragraph.
  const comparison =
    /\b(?:compar\w*|versus|vs|differ\w*|mix\w* up|confus\w*|distinguish|each change)\b/.test(
      text,
    )
  const pair = comparison
    ? text
        .replace(
          /\b(?:i|keep|mix\w* up|confuse|how|what|are|the|a|do|does|they|please|actually|each|change|distinguish|between|differ\w*|explain|compar\w*)\b/g,
          " ",
        )
        .replace(/\s+/g, " ")
        .trim()
        .split(/\s+(?:and|or|vs|versus|from)\s+/)
    : []
  if (pair.length === 2 && pair.every(Boolean)) terms = pair.join(" ")
  if (/\baccelerator\b/.test(text)) {
    if (!/\breferrals?\b/.test(text)) return
    scope = "^3[.]"
    terms = concepts(text.replace(/\b(?:after )?(?:the )?accelerator\b/g, ""))
  }
  if (/\b(?:after|before)\b/.test(terms)) return
  if (
    /\btalent hunt\b/.test(text) ||
    (/\btalent hunt\b/.test(previous) && /\b(?:that|it|this)\b/.test(text))
  ) {
    scope = "^6[.]"
    if (/\breview(?:ed)?\b/.test(previous) && /\b(?:that|this)\b/.test(text))
      terms = "review " + terms
    terms = terms
      .replace(/\btalent hunt\b/g, "")
      .replace(/\bsubmission reviewed\b/, "review feedback")
      .trim()
  }
  // Validate numeric qualifiers against the actual age-of-career range in the row.
  const years = terms.match(
    /\b(\d+|one|two|three|four|five|six|seven|eight) years?(?: (?:of )?experience)?\b/,
  )
  if (years) {
    scope = "4[.]8 "
    terms = terms.replace(years[0], "").trim()
  }
  const language = /^(?:programming )?language(?: written)?$/.test(terms)
  if (language && previous.includes("project")) {
    scope = "5[.][1-5] "
    terms = concepts(previous)
  }
  if (!terms || (terms.split(" ").length < 2 && scope.startsWith("^(1"))) return
  const matches = await pool.query<{ id: string; body: string }>(
    `
    SELECT id,body FROM kb_sections,plainto_tsquery('english',$2) q
    WHERE revision=$1 AND heading ~* $3
      AND to_tsvector('english',regexp_replace(heading||' '||body,'[-]',' ','g')) @@ q
      AND (NOT $4 OR body ~* '\\m(python|javascript|typescript|java|rust|golang)\\M')
    ORDER BY ts_rank_cd(to_tsvector('english',body),q) DESC,id LIMIT 3`,
    [revision, terms, scope, language],
  )
  const hit =
    pair.length === 2 && pair.every(Boolean)
      ? matches.rows.find(({ body }) => {
          const sentences = body
            .toLowerCase()
            .replace(/-/g, " ")
            .split(/[.!?]\s+/)
          return pair.every((topic) =>
            sentences.some((sentence) => sentence.startsWith(topic + " ")),
          )
        })
      : matches.rows[0]
  if (
    !hit ||
    (matches.rows.length > 1 && (language || terms.split(" ").length < 2))
  )
    return
  if (years) {
    const range = hit.body.match(/(\d+) to (\d+)(\+)? years/)
    const n =
      Number(years[1]) ||
      [
        "",
        "one",
        "two",
        "three",
        "four",
        "five",
        "six",
        "seven",
        "eight",
      ].indexOf(years[1])
    if (!range || n < Number(range[1]) || (!range[3] && n > Number(range[2])))
      return
  }
  return hit.id
}
