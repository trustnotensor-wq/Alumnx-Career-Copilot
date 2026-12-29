import { cityName } from "@/server/jobs/constraints"
import { compareJobs, type Comparison } from "@/server/jobs/compare"
import {
  changeQuery,
  type PreferenceCommand,
} from "@/server/jobs/preference-command"
import type { RoleQuery } from "@/server/jobs/query"
import type { RankedJob } from "@/server/jobs/rank"
import type { shortlist } from "@/server/jobs/shortlist"
import type { ProfileEvidence } from "@/server/profile/extract"

export type Preferences = {
  snapshotId: string
  revision: number
  confirmed: RoleQuery
  proposed?: RoleQuery
  undo?: RoleQuery
  selectedId?: string
}

type LocalResult = {
  intent: "refine" | "clarify"
  reply: string
  clarification: string | null
  cards: string[]
  evidence: string[]
  jobs?: RankedJob[]
  comparison?: Comparison
  preferences?: Preferences
  retrievedAt?: string
}

export const clarifyChange = (
  reply: string,
  retrievedAt?: string,
): LocalResult => ({
  intent: "clarify",
  reply,
  clarification: reply,
  retrievedAt,
  cards: [],
  evidence: [],
})

type Search = Awaited<ReturnType<typeof shortlist>>
export const savedPool = (source: Search) => [
  ...source.jobs,
  ...source.snapshot!.remaining,
  ...source.snapshot!.uncertain,
  ...source.snapshot!.excluded,
]

export const preferenceTurn = (
  command: PreferenceCommand,
  state: Preferences,
  source: Search,
  profile: ProfileEvidence & { revision: number },
): LocalResult => {
  const snapshot = source.snapshot
  if (
    !snapshot ||
    snapshot.revision !== profile.revision ||
    state.revision !== profile.revision
  )
    return clarifyChange(
      "Please search again with your current profile before changing filters.",
    )
  const { retrievedAt } = snapshot
  const { confirmed, proposed, undo } = state
  if ((command.kind === "apply" || command.kind === "undo") && command.field) {
    const change = proposed ?? (command.kind === "undo" ? undo : undefined)
    if (change && change[command.field] === confirmed[command.field])
      return clarifyChange(
        `That change doesn’t affect the ${command.field} filter. Which change do you mean?`,
        retrievedAt,
      )
  }
  const show = (
    before: RoleQuery,
    after: RoleQuery,
    preferences: Preferences,
    reply: string,
  ): LocalResult => {
    const { jobs, comparison } = compareJobs(
      savedPool(source),
      profile,
      before,
      after,
    )
    return {
      intent: "refine",
      reply:
        reply +
        " " +
        (jobs.length
          ? "Showing " +
            jobs.length +
            " supported " +
            (jobs.length === 1 ? "fit." : "fits.")
          : "No supported fits. Which filter would you revisit?"),
      cards: jobs.map((job) => job.id),
      jobs,
      preferences,
      comparison,
      retrievedAt,
      evidence: [],
      clarification: null,
    }
  }
  const preview = (after: RoleQuery) =>
    show(
      confirmed,
      after,
      { ...state, proposed: after },
      "Preview only. Your saved filters are unchanged. Say “Apply that change” to confirm.",
    )
  const apply = (after: RoleQuery) =>
    show(
      confirmed,
      after,
      { ...state, confirmed: after, undo: confirmed, proposed: undefined },
      "Change applied. Say “Undo” to restore your previous filters.",
    )
  switch (command.kind) {
    case "edit": {
      const after = changeQuery(confirmed, command)
      if (!after)
        return clarifyChange(
          "Which city, work mode or minimum annual salary in INR should I change?",
          retrievedAt,
        )
      if (
        cityName(after.city ?? "") === cityName(confirmed.city ?? "") &&
        after.mode === confirmed.mode &&
        (after.salary ?? null) === (confirmed.salary ?? null)
      )
        return show(
          confirmed,
          confirmed,
          { ...state, proposed: undefined },
          "Saved filters unchanged.",
        )
      return command.preview ? preview(after) : apply(after)
    }
    case "apply":
      return proposed
        ? apply(proposed)
        : clarifyChange(
            "There’s no pending change to apply. Which filter would you like to preview?",
            retrievedAt,
          )
    case "undo":
      if (proposed)
        return show(
          proposed,
          confirmed,
          { ...state, proposed: undefined },
          "Preview discarded. Saved filters are unchanged.",
        )
      return undo
        ? show(
            confirmed,
            undo,
            { ...state, confirmed: undo, undo: undefined },
            "Previous filters restored.",
          )
        : clarifyChange(
            "There’s no change to undo for this search.",
            retrievedAt,
          )
    case "compare":
    case "preview":
      if (proposed) return preview(proposed)
      return undo
        ? show(undo, confirmed, state, "Here’s what changed.")
        : clarifyChange("Which change would you like to compare?", retrievedAt)
    case "clarify":
      return clarifyChange(
        "Which city, work mode or minimum annual salary in INR would you like to change?",
        retrievedAt,
      )
  }
}
