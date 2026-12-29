import type { Pool } from "pg"

// Choose a field of the published timetable. A duration, an event date
// and a time of day are different answers even for the same course.
const activity = (text: string) => {
  if (
    /\b(?:weekday\w*|daily|per day|each day|every day|a day)\b/.test(text) &&
    /\b(?:hours?|how much time|time commitment|workload|time required)\b/.test(
      text,
    ) &&
    !/\b(?:live|ta|support|debugging|office|class|assessment|saturday)\b/.test(
      text,
    )
  )
    return /hours per weekday/i
  if (
    !/\b(?:time|when|hours?|schedule|timings?|days|(?:what|which) day|dates?|slot\w*)\b/.test(
      text,
    )
  )
    return
  if (
    /\b(?:ta|teaching assistants?|debug\w*|unstuck|doubts?|troubleshoot\w*|coding (?:help|questions)|code (?:breaks?|fails?)|help with (?:my )?code)\b/.test(
      text,
    )
  )
    return /\bTA support\b/i
  if (/\b(?:quiz\w*|assessments?|tests?|interview prep)\b/.test(text))
    return /\bassessment\b/i
  if (
    /\b(?:saturdays?|weekends?|demo day|capstone|orchard agent)\b/.test(text) &&
    !text
      .replace(
        /\b(?:what|when|where|how|which|at|the|a|my|our|to|i|we|me|everyone|will|on|of|by|and|you|us|do|does|is|it|have|for|are|can|need|should|must|be|day|days|date|time|timings?|schedule|start|end|hours?|long|work|run|take|place|project|classes|live|hands on|present|show|demo|demonstrate|weekends?|saturdays?|sessions?|this|course|program|accelerator|ai|fde|capstone|orchard|agent|alumnx|ist)\b/g,
        "",
      )
      .trim()
  )
    return /\bSaturday\b/i
}

export const timetable = async (
  pool: Pick<Pool, "query">,
  revision: string,
  text: string,
  previous: string,
) => {
  const course =
    /\b(?:accelerator|(?:this|the) (?:course|cohort|batch|program)|orchard agent|capstone|saturday project session|demo day)\b/
  if (!course.test(text) && !course.test(previous)) return []
  if (
    /\b(?:orchard agent|capstone)\b/.test(text) &&
    /\b(?:deliver|produce|do|build|output|accomplish)\b/.test(text) &&
    !text
      .replace(
        /\b(?:what|which|exactly|does|will|my|our|we|the|ai|by|on|demo|day|orchard|agent|capstone|do|deliver|produce|output|accomplish|build|project|for|accelerator|fde)\b/g,
        "",
      )
      .trim()
  ) {
    const { rows } = await pool.query<{ id: string }>(
      "SELECT id FROM kb_sections WHERE revision=$1 AND heading ~ '3[.]1 ' AND week IS NULL AND body ILIKE '%by demo day%' AND body ILIKE '%orchard agent%' LIMIT 2",
      [revision],
    )
    return rows.length === 1 ? [rows[0].id] : []
  }
  if (
    !activity(text)?.test("Saturday") &&
    /\b(?:and|also|plus) (?:what|which|how|when|who|where|can|do|does|is|are)\b/.test(
      text,
    )
  )
    return []
  const availability = freeFrom(text)
  if (
    /\b(?:mentor\w*|hunt|workshops?|payments?|pay|fees?|prices?|charges?|costs?|refund\w*|resit|minimum|maximum|sundays?|record\w*|missed|mandatory|guarantee\w*|cancel\w*|taxi|uber|transport|travel|attendance|scholarships?|reschedule\w*|refunds?)\b/.test(
      text,
    )
  )
    return []
  if (!availability && /\d/.test(text)) return []
  const field = activity(text)
  if (!field && !availability) return []
  if (/\b(?:weekends?|saturdays?)\b/.test(text) && !field?.test("Saturday"))
    return []
  const { rows } = await pool.query<{ id: string; body: string }>(
    "SELECT id,body FROM kb_sections WHERE revision=$1 AND heading ~ '3[.]1 .* › How the week works$' LIMIT 16",
    [revision],
  )
  if (availability)
    return rows.filter((row) => weekday.test(row.body)).map((row) => row.id)
  const hits = rows.filter((row) => field?.test(row.body))
  return hits.length === 1 ? hits.map((row) => row.id) : []
}

const weekday = /\nMon to Fri, .+ IST \| /
const freeFrom = (question: string) => {
  const value = question.match(
    /\b(?:finish(?:es)? (?:work|my shift)|(?:work|shift|office) ends?|free|available|off work|work until|join|log off)(?: (?:only|from|at|after|by))* (1[0-2]|0?[1-9])(?:[: ]([0-5]\d))? (am|pm) ist\b/i,
  )
  if (
    !value ||
    !/\b(?:weekdays?|sessions?|classes|miss|attend|overlap)\b/i.test(question)
  )
    return
  return minutes(value[1], value[2], value[3])
}
const minutes = (hour: string, minute: string | undefined, period: string) =>
  ((Number(hour) % 12) + (period.toLowerCase() === "pm" ? 12 : 0)) * 60 +
  Number(minute ?? 0)

// Use only time ranges present in the pinned row. The end marker is
// inherited for "9 to 10 PM", but not for "11 AM to 1 PM".
export const compareSchedule = (question: string, rows: string[]) => {
  const cutoff = freeFrom(question)
  if (!cutoff || !rows.length || !rows.every((body) => weekday.test(body)))
    return
  const events: { start: number; line: string }[] = []
  for (const body of rows) {
    const [, line] = body.split("\n")
    const [window, activity] = line.split(" | ")
    for (const match of window.matchAll(
      /(\d+)(?::(\d+))?(?: (AM|PM))? to (\d+)(?::(\d+))? (AM|PM)/g,
    )) {
      const start = minutes(match[1], match[2], match[3] ?? match[6])
      const end = minutes(match[4], match[5], match[6])
      const label =
        end <= cutoff
          ? "Before you finish"
          : start < cutoff
            ? "In progress when you finish"
            : start === cutoff
              ? "Starts when you finish"
              : "Starts after you finish"
      events.push({
        start,
        line: label + " · " + match[0] + " IST · " + activity,
      })
    }
  }
  if (events.length >= rows.length)
    return (
      "Monday to Friday\n" +
      events
        .sort((a, b) => a.start - b.start)
        .map((event) => event.line)
        .join("\n")
    )
}
