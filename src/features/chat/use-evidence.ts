import { useState } from "react"
import type { Fact, ProfileEvidence } from "@/server/profile/extract"

export const useEvidence = (profile: ProfileEvidence) => {
  const [selected, select] = useState<Fact>()
  const months = profile.experienceMonths
  const groups = [
    { title: "Skills", facts: profile.skills },
    { title: "Qualifications", facts: profile.qualifications },
    {
      title: months
        ? `Experience · ${months} ${months === 1 ? "month" : "months"}`
        : "Experience",
      facts: profile.experience,
    },
  ]
  const actions = (fact: Fact) => ({
    onFocus: () => select(fact),
    onClick: () => select(fact),
    onMouseEnter: () => select(fact),
    "aria-pressed": selected === fact,
  })
  return { groups, actions, selected }
}
