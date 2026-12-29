import type { Pool } from "pg"

// A semantic selector can confuse related facts (tuition vs a processing
// fee, or a different intake). Require explicit evidence for such details.
const facets = [
  /\b(?:founder|founded|ceo|vijender|pochampally)\b/i,
  /\bmentorship\b/i,
  /\b(?:talent hunt|hackathon)\b/i,
  /\bstandard\b/i,
  /\b(?:emi|instalm?ents?|installments?)\b/i,
  /\b(?:refund\w*|money back|reimburs\w*)\b/i,
  /\b(?:cancel\w*|withdraw\w*)\b/i,
  /\b(?:discounts?|waivers?|concessions?)\b/i,
  /\b(?:financial aid|scholarships?)\b/i,
  /\b(?:transport\w*|commut\w*|taxi|travel|airfare|cab|uber)\b/i,
  /\b(?:process\w* (?:fee|charge)s?|surcharges?)\b/i,
  /\b(?:salary|salaries|ctc|lpa|compensation)\b/i,
  /\b(?:wait(?:ing)? ?list\w*)\b/i,
  /\b(?:guarantee\w*|assured)\b/i,
  /\b(?:recordings?|recorded)\b/i,
  /\b(?:certificat\w*|credential\w*)\b/i,
  /\b(?:career|employment|work) (?:gap|break)s?\b/i,
  /\bvisas?\b/i,
  /\bdiplomas?\b/i,
  /\b(?:ph[.]?d|doctorate)\b/i,
  /\b(?:thesis|dissertation)\b/i,
  /\b(?:c?gpa|grade point average)\b/i,
  /\bpatents?\b/i,
  /\b(?:deadline|last date|closes?|closing date|due date)\b/i,
]

export const matchesQualifiers = (
  question: string,
  rows: { heading: string; body: string }[],
) => {
  const evidence = rows
    .map((row) => row.heading + " " + row.body)
    .join("\n")
    .toLowerCase()
  if (facets.some((facet) => facet.test(question) && !facet.test(evidence)))
    return false
  // A founder's education or a program overview cannot establish an
  // admissions policy. A credential must appear in program evidence.
  if (/\b(?:accelerator|mentorship|cohort|course|program)\b/i.test(question)) {
    const prerequisites = [
      /\bdegrees?\b/i,
      /\bdiplomas?\b/i,
      /\bvisas?\b/i,
      /\b(?:coding|programming|code)\b/i,
    ]
    if (
      prerequisites.some(
        (term) =>
          term.test(question) &&
          !rows.some(
            (row) => /\b3[.][12]\b/.test(row.heading) && term.test(row.body),
          ),
      )
    )
      return false
  }
  // A question can name more than one language. Require each one.
  const anchors = [
    ...question.matchAll(
      /\b(?:english|hindi|telugu|tamil|kannada|marathi|bengali|malayalam|gujarati|punjabi|urdu|odia|spanish|french|german)\b/gi,
    ),
    ...question.matchAll(
      /\b(?:20\d{2}|week\s+\d+|(?:iit|iim|nit|iiit) [a-z]+)\b/gi,
    ),
    ...question.matchAll(
      /\b[a-z-]+(?=\s+(?:fee|charge|course|accelerator)\b)/gi,
    ),
    ...question.matchAll(/\b(?:teaches?|covers?|learn)\s+([a-z][\w.+#-]*)\b/gi),
  ].map((m) => (m[1] ?? m[0]).toLowerCase().replace(/\s+/g, " "))
  return anchors.every(
    (term) =>
      /^(?:in|at|on|by|from|during|with|for|processing|a|an|that|this|the|it|my|to|us|me|these|those|what|which|how|you|about|is|any|our|all|your|total|program|tuition|full|ai|fde|its|of|new|current|next)$/.test(
        term,
      ) || new RegExp("\\b" + RegExp.escape(term) + "\\b", "i").test(evidence),
  )
}

// Recall only. A partial lexical hit never authorizes an answer.
// Prefer headings for the subject, and row text for the requested attribute.
export const candidateSections = async (
  pool: Pick<Pool, "query">,
  revision: string,
  question: string,
  previous: string,
) => {
  const words = (text: string) =>
    text
      .toLowerCase()
      .match(/[a-z0-9]{2,}/g)
      ?.filter(
        (w) =>
          !/^(?:alumnx|labs|ai|tell|please|give|any|does|could|would|want|need|like|know|also|explain|show|get)$/.test(
            w,
          ),
      )
      .slice(0, 40) ?? []
  const terms = words(question)
  if (!terms.length) return []
  const result = await pool.query<{
    id: string
    heading: string
    body: string
  }>(
    `
 WITH terms AS (
  SELECT t,MAX(weight) weight FROM (
   SELECT unnest(tsvector_to_array(to_tsvector('english',$2))) t, 3 weight
   UNION ALL SELECT unnest(tsvector_to_array(to_tsvector('english',$3))), 2
  ) c GROUP BY t
 ), sections AS MATERIALIZED (
   SELECT id, heading, body,tsvector_to_array(to_tsvector('english',heading)) h,
      tsvector_to_array(to_tsvector('english',body)) b
   FROM kb_sections WHERE revision=$1
 ), hits AS (
   SELECT id,t,weight, t=ANY(h) title, t=ANY(b) direct, count(*) OVER(PARTITION BY t) frequency
   FROM sections JOIN terms ON t=ANY(h) OR t=ANY(b)
 ), ranked AS (
   SELECT id,sum(weight*(title::int + 2*direct::int)*ln(1+200.0/frequency)) score
   FROM hits GROUP BY id ORDER BY score DESC,id LIMIT 16
 )
 SELECT id,heading,body FROM ranked JOIN sections USING(id) ORDER BY score DESC,id`,
    [revision, terms.join(" "), words(previous).join(" ")],
  )
  return result.rows
}
