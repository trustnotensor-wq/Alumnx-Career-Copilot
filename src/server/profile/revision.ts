import { isDeepStrictEqual } from "node:util"
import { extractResume } from "@/server/profile/extract"

export const revise = async (
  text: string,
  revision: number,
  invoke: (stage: "extraction", context: string) => Promise<unknown>,
) => {
  const evidence = extractResume(text)
  const facts = [
    ...evidence.skills,
    ...evidence.qualifications,
    ...evidence.experience,
  ]
  if (!facts.length) throw Error("No supported evidence")
  const context = JSON.stringify(
    facts.map(({ value, excerpt }) => ({ value, excerpt })),
  )
  const values = await invoke("extraction", context)
  if (
    !isDeepStrictEqual(
      values,
      facts.map((fact) => fact.value),
    )
  )
    throw Error("Unsupported extraction")
  return {
    intent: "profile",
    profile: { ...evidence, revision },
    reply:
      "Development reply · Review the evidence below. Missing details remain unknown.",
  }
}
