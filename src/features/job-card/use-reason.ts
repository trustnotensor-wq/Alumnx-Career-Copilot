import type { RankedJob } from "@/server/jobs/rank"
import { useState } from "react"

type Reason = RankedJob["reasons"][number]
const labels: Record<Reason["field"], string> = {
  skills: "Listed",
  requiredSkills: "Required",
  qualifications: "Qualification",
  experience: "Experience",
  title: "Title",
}
export const useReason = (reasons: Reason[]) => {
  const [selected, select] = useState<Reason>()
  const choices = reasons.map((reason) => ({
    label:
      labels[reason.field] +
      " · " +
      reason.value +
      (reason.field === "experience" ? " ↔ " + reason.fact.value : ""),
    actions: {
      onFocus: () => select(reason),
      onClick: () => select(reason),
      "aria-pressed": selected === reason,
    },
  }))
  return {
    choices,
    fact: selected && reasons.includes(selected) ? selected.fact : undefined,
  }
}
