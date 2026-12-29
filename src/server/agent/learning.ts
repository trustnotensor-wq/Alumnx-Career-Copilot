import { selectedCard } from "@/server/agent"
import {
  explicitTopics,
  priorityPhrase,
  type LearningRequest,
} from "@/server/agent/learning-request"
import { analyzeGaps, gapSummary, type GapReport } from "@/server/jobs/gaps"
import { savedPool, type Preferences } from "@/server/jobs/preferences"
import { rankJobs } from "@/server/jobs/rank"
import type { shortlist } from "@/server/jobs/shortlist"
import type { ProfileEvidence } from "@/server/profile/extract"
import type { KnowledgeAnswer } from "@/server/knowledge"

export type LearningScope = {
  selectionId: string
  ids: string[]
  focus: string[]
}
type Context = {
  profile?: ProfileEvidence & { revision: number }
  preferences?: Preferences
  selectionId?: string
  learning?: LearningScope
  text: string
  cards: string[]
  loadSource: () => Promise<Awaited<ReturnType<typeof shortlist>> | undefined>
  lessons: (skills: string[]) => Promise<KnowledgeAnswer>
}
type Answer = Partial<KnowledgeAnswer> & {
  intent: "learning" | "clarify"
  reply: string
  gapReport?: GapReport
  learning?: LearningScope
  retrievedAt?: string
}

const clarify = (reply: string): Answer => ({
  intent: "clarify",
  reply,
  clarification: reply,
})

const selectedJobs = ({
  text,
  cards,
  preferences,
  learning,
  selectionId,
}: Context) => {
  const shown = [...new Set(cards)]
  const ordinals =
    text
      .replace(priorityPhrase, "")
      .match(
        /\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th))\b/gi,
      ) ?? []
  if (ordinals.length) {
    const ids = ordinals.map((word) => selectedCard(word, shown))
    if (
      ids.some((id) => !id) ||
      (ids.length > 1 && !/\band\b/i.test(text)) ||
      /\bor\b/i.test(text)
    )
      return []
    return [...new Set(ids.filter((id): id is string => !!id))]
  }
  if (/\bboth\b/i.test(text)) return shown.length === 2 ? shown : []
  if (/\b(?:jobs|roles|listings|positions|shortlist|all)\b/i.test(text))
    return shown
  const selected = preferences?.selectedId
  if (
    !/\b(?:this|that|selected) (?:job|role|listing|one)\b/i.test(text) &&
    learning &&
    learning.selectionId === selectionId
  )
    return learning.ids
  if (selected) return shown.includes(selected) ? [selected] : []
  if (
    shown.length !== 1 &&
    /\b(?:this|that|selected) (?:job|role|listing|one)\b/i.test(text)
  )
    return []
  return shown
}

export const learningTurn = async (
  request: LearningRequest,
  context: Context,
): Promise<Answer | null> => {
  const { preferences, selectionId, profile, cards } = context
  if (!profile)
    return clarify(
      "Attach a résumé with your permission so I can compare its evidence with a shortlist.",
    )
  const source = await context.loadSource()
  if (
    !preferences ||
    !selectionId ||
    !cards.length ||
    !source?.snapshot ||
    preferences.revision !== profile.revision ||
    source.snapshot.revision !== profile.revision
  )
    return clarify(
      "I need supported jobs for this résumé. Which role should I search for?",
    )
  const { fits } = rankJobs(
    savedPool(source),
    profile,
    preferences.proposed ?? preferences.confirmed,
  )
  const ids = selectedJobs(context)
  const jobs = fits.slice(0, 3).filter((job) => ids.includes(job.id))
  if (!jobs.length || jobs.length !== ids.length)
    return clarify("Which current job should I compare?")
  const report = analyzeGaps(jobs, profile)
  const { gaps } = report
  const { kind } = request
  const count = (gap: GapReport["gaps"][number]) =>
    gap.required.length + gap.mentioned.length
  const prior =
    context.learning?.selectionId === selectionId
      ? context.learning.focus
      : undefined
  const explicit =
    kind === "named" || kind === "lessons" ? explicitTopics(context.text) : []
  const named = [
    ...gaps.map((gap) => gap.skill),
    ...report.matched.map((fact) => fact.value),
  ]
  const focus = explicit.length
    ? explicit
    : kind === "named"
      ? named.filter((skill) =>
          new RegExp(
            "(?<![\\w+#.])" + RegExp.escape(skill) + "(?![\\w+#])",
            "i",
          ).test(context.text),
        )
      : kind === "lessons" &&
          prior &&
          !/\b(?:these|those) skills\b/i.test(context.text)
        ? prior
        : gaps
            .filter((gap) => {
              if (kind === "shared") return count(gap) === jobs.length
              if (kind === "priority") return count(gap) === count(gaps[0])
              return true
            })
            .map((gap) => gap.skill)
  if (kind === "lessons" && !focus.length && gaps.length)
    return clarify("Which skill should I check in the curriculum?")
  if (kind === "named" && !focus.length) return null
  const sharedMissing = kind === "shared" && !focus.length
  const summary = sharedMissing
    ? "I couldn’t verify a shared skill gap across all " +
      jobs.length +
      " selected jobs."
    : gapSummary(report, kind === "priority")
  const lesson =
    request.lessons && focus.length ? await context.lessons(focus) : undefined
  const next = kind === "priority" && focus.length > 1 && !lesson
    ? "To check for lessons, ask “Does Alumnx teach them?”"
    : undefined
  const gapReport =
    lesson && kind !== "gaps"
      ? {
          ...report,
          gaps: gaps.filter((g) =>
            focus.some(
              (skill) => skill.toLowerCase() === g.skill.toLowerCase(),
            ),
          ),
        }
      : report
  return {
    ...lesson,
    intent: "learning",
    reply:
      lesson && (kind === "named" || kind === "lessons")
        ? lesson.reply
        : [summary, lesson?.reply, next].filter(Boolean).join("\n\n"),
    gapReport,
    retrievedAt: source.snapshot.retrievedAt,
    learning: { selectionId, ids, focus },
  }
}
