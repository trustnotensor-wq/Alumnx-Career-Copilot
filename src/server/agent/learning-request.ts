import { knownSkill } from "@/server/profile/extract"

export type LearningRequest = {
  kind: "gaps" | "priority" | "shared" | "lessons" | "named"
  lessons: boolean
}

export const priorityPhrase =
  /\b(?:learn|study|focus on|work on|prioriti[sz]e) (?:first|next)\b/i

export const explicitTopics = (text: string) => {
  const followUp = text
    .trim()
    .match(/^(?:and|what about|how about) (.+?)[?.!]*$/i)?.[1]
  if (followUp)
    return followUp
      .split(/\s*(?:,|\band\b|&)\s*/i)
      .map(knownSkill)
      .filter((skill): skill is string => !!skill)
  const list = text
    .trim()
    .match(
      /^(?:(?:which|what) week (?:covers|teaches)|does alumnx teach|where do you teach) (.+?)[?.!]*$/i,
    )?.[1]
  if (
    !list ||
    /\b(?:it|them|these|those|this|that|skills?|curriculum)\b/i.test(list)
  )
    return []
  return list.split(/\s*(?:,|\band\b|&)\s*/i).filter(Boolean)
}

export const learningRequest = (
  text: string,
  continuing: boolean,
): LearningRequest | null => {
  if (/\bpost[_ ](?:a )?job\b/i.test(text)) return null
  const lessons =
    /\b(?:teach(?:es)?|taught|lessons?|curriculum|covered|covers?|week|syllabus|training|learn (?:it|them|these|those|this) (?:in|at|with))\b/i.test(
      text,
    )
  const skills =
    /\b(?:skills?|technologies|tools?|requirements?|competencies)\b/i.test(text)
  if (
    skills &&
    /\b(?:shared|common|every listing|(?:in|across) both|both (?:jobs|roles|listings) (?:mention|require|list))\b/i.test(
      text,
    )
  )
    return { kind: "shared", lessons }
  if (
    priorityPhrase.test(text) ||
    /\b(?:skills? (?:should i )?prioriti[sz]e|top (?:skill|gap)|most important skill)\b/i.test(
      text,
    )
  )
    return { kind: "priority", lessons }
  if (
    /\bskill gaps?\b/i.test(text) ||
    (skills &&
      /\b(?:missing|miss|gaps?|lack(?:ing)?|unverified|need to learn|don['’]t have|not (?:in|on) my|am i short)\b/i.test(
        text,
      ))
  )
    return { kind: "gaps", lessons }
  if (
    lessons &&
    (/\b(?:these|those|such|missing) skills?\b/i.test(text) ||
      (continuing &&
        /\b(?:it|them|these|those|that skill|this skill|where exactly|which week|what week)\b/i.test(
          text,
        )))
  )
    return { kind: "lessons", lessons: true }
  if (
    continuing &&
    /^(?:and |what about |how about |does alumnx teach |where (?:do you teach|is) )/i.test(
      text.trim(),
    )
  )
    return { kind: "named", lessons: true }
  return null
}
