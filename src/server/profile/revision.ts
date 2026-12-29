import { isDeepStrictEqual } from "node:util"
import { extractResume, type ProfileEvidence } from "@/server/profile/extract"

export class NotResumeError extends Error {
  constructor() {
    super(
      "This doesn't look like a résumé. Please attach your résumé as a PDF, DOC or DOCX file.",
    )
  }
}

// A skill mention alone is common in invoices, syllabi and job listings.
// Inspect structure locally. Never include these signals in the model context.
const resemblesResume = (text: string, evidence: ProfileEvidence) => {
  const lines = text.replace(/^[ \t•-]+/gm, "")
  const opening = lines.slice(0, 1500)
  if (
    /^(?:invoice|receipt|meeting notes|syllabus|job (?:description|posting|opening)|position description|apply now|dear hiring manager)\b/im.test(opening) ||
    /\b(?:we(?: are|['’]re) hiring|how to apply|applicants must|the ideal candidate)\b/i.test(opening)
  )
    return false

  const sections = [
    /^(?:technical |core |key )?skills\b/im,
    /^(?:professional |work |relevant )?(?:experience|employment|work history)\b/im,
    /^(?:education|academic background|qualifications?)\b/im,
    /^(?:personal |selected |academic )?projects?\b/im,
    /^(?:professional summary|career objective|certifications?)\b/im,
  ].filter((section) => section.test(lines))

  const candidateHeader =
    /^(?:résumé|resume|curriculum vitae|cv)(?:$|[\s:|])/im.test(opening) ||
    /\S@\S+\.\S|linkedin\.com\/in\//i.test(opening)
  return (
    sections.length >= 2 ||
    (candidateHeader &&
      (sections.length > 0 || evidence.experience.length > 0)) ||
    (evidence.experience.length > 0 && evidence.qualifications.length > 0)
  )
}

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
  if (!facts.length || !resemblesResume(text, evidence))
    throw new NotResumeError()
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
      "I’ve read your résumé. Check the details below. What role should I look for? Try “Find Python developer jobs in Bengaluru.”",
  }
}
