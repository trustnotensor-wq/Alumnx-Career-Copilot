import { lessonFollowUp, roleDefinition } from "@/server/knowledge/contextual"

type Context = {
  text: string
  previous: string
  jobs: boolean
  searching: boolean
  filter: boolean
  hasShortlist: boolean
}

// Order matters. A request for placement advice can also say “find a job”.
// Resolve the explicit action first and leave only ambiguous input to intake.
export const explicitIntent = (
  text: string,
  previous: string,
  hasShortlist: boolean,
  awaitingRole = false,
) => {
  if (/\bpost[_ ](?:a )?job\b/i.test(text)) return "clarify"
  const jobs = /\b(jobs?|roles?|openings?|vacancies|positions?)\b/i.test(text)
  const searching = /\b(find|search|refresh|looking for)\b/i.test(text)
  const filter =
    /\b(only|filter|refine|included?|exclude|remove|instead)\b/i.test(text)
  const context = { text, previous, hasShortlist, jobs, searching, filter }
  if (placementQuestion(text)) return "program"
  if (jobs && searching) return "search"
  if (
    technicalQuestion(context) ||
    careerAndProgramQuestion(context) ||
    courseOrAlumniQuestion(context)
  )
    return "program"
  if (jobs && filter) return hasShortlist ? "refine" : "search"
  if (jobs && /\bexplain\b/i.test(text)) return "explain"
  if (curriculumQuestion(context)) return "program"
  if (
    /\b(why (this|that|the)|explain|(?:this|that) one|(?:\d+(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) (?:one|job|role))\b/i.test(
      text,
    )
  )
    return "explain"
  if (
    searching ||
    /^(?:[\w.+#-]+ ){0,4}(?:developer|engineer|analyst|designer|manager|scientist|architect|intern)s?(?: in [\p{L} -]{2,48})?[.!]?$/iu.test(
      text.trim(),
    )
  )
    return "search"
  if (filter) return "refine"
  if (jobs) return "search"
  if (
    /\b(alumnx|langgraph|mcp|model context protocol|vijender|fees?|pricing|batch|eligibility|refunds?|contact)\b/i.test(
      text,
    )
  )
    return "program"
  if (
    /\b(?:alumnx|talent hunt|accelerator|mentorship|teach(?:es)?|taught|instructors?|founder|mentors?|curriculum|lessons?|which week|what week)\b/i.test(
      previous,
    ) &&
    !/\b(?:job|jobs|openings?|roles?|search|vacancies|hiring)\b/i.test(
      previous,
    ) &&
    /^(?:and\s+)?(?:(?:what|how) about |(?:what|which|how|when|where|who)\b.*\b(?:it|that|these|they|those|this|he|she|his|her|their)\b)/i.test(
      text.trim(),
    ) &&
    !awaitingRole &&
    !hasShortlist
  )
    return "program"
  if (awaitingRole && /^[\w.+#-]+(?: [\w.+#-]+){0,3}$/.test(text.trim()))
    return "search"
}

const placementQuestion = (text: string) => {
  // Questions about placement or a course benefit are not permission to
  // send a new job query, even if they mention "finding a job".
  if (
    /\b(?:job placement|placement support|placement guarantee|job guarantee)\b/i.test(
      text,
    ) ||
    (/\b(?:course|accelerator|alumnx|program|cohort)\b/i.test(text) &&
      /\b(?:help|helps|guarantee\w*|assist\w*)\b/i.test(text) &&
      /\b(?:find|get|land|placed|placements?)\b/i.test(text))
  )
    return true
  return false
}

const technicalQuestion = ({ text, jobs, searching }: Context) => {
  if (roleDefinition(text)) return true
  if (
    !jobs &&
    !searching &&
    /\b(?:rag|mcp|embeddings?|fine[- ]?tuning|langchain|langgraph)\b/i.test(
      text,
    ) &&
    /\b(?:compar\w*|contrast|versus|vs|differ\w*|mix\w* up|confus\w*|distinguish)\b/i.test(
      text,
    ) &&
    !/\b(?:listing|candidate|resume|résumé|cv|first|second|third|this one|that one)\b/i.test(
      text,
    )
  )
    return true
  return false
}

const careerAndProgramQuestion = ({
  text,
  previous,
  hasShortlist,
  jobs,
  searching,
  filter,
}: Context) => {
  // A question about a career path is different from an instruction to
  // look up listings. Keep bare role titles and filter commands actionable.
  const question =
    /\b(?:where|which|who|why|how|what|when|can|could|will|do|does|is|should|would|are)\b/i.test(
      text,
    )
  const guidance =
    /\b(?:career|roadmap|advise|advice|suggest\w*|recommend\w*|target\w*|bec[oa]m\w*|portfolio|interviews?|open[- ]source)\b/i.test(
      text,
    )
  const activeProgram =
    /\b(?:alumnx|accelerator|program|course|mentorship|talent hunt|workshops?|curriculum)\b/i.test(
      previous,
    )
  if (
    question &&
    !searching &&
    !/\b(?:this|that|these|those|first|second|third) (?:one|role|job|listing)s?\b/i.test(
      text,
    )
  ) {
    if (
      guidance &&
      /\b(?:fde|alumnx|graduates?|student|engineer|portfolio|career)\b/i.test(
        text,
      ) &&
      !/\b(?:openings?|vacancies|jobs|roles|hiring)\b/i.test(text)
    )
      return true
    if (
      activeProgram &&
      !hasShortlist &&
      !jobs &&
      !filter &&
      !/\b(?:resume|résumé|cv|salary|hiring|openings?|remote|office|hybrid|developer jobs|employer)\b/i.test(
        text,
      ) &&
      /\b(?:hours?|times?|attend(?:ance)?|languages?|debug\w*|help|sessions?|support|channels?|mentors?|mentoring|projects?|study|equipment|schedule|repository|repo|github|participat\w*|eligib\w*|registration|submit\w*|apply|fees?|cost|prices?|tuition|placements?|videos?)\b/i.test(
        text,
      )
    )
      return true
  }
  return false
}

const courseOrAlumniQuestion = ({
  text,
  previous,
  hasShortlist,
  jobs,
  searching,
}: Context) => {
  if (!hasShortlist && lessonFollowUp(text, previous)) return true
  if (
    !jobs &&
    !searching &&
    /^(?:how|what|which)\b/i.test(text.trim()) &&
    /\b(?:helped|credited|attributed)\b/i.test(text) &&
    /\b(?:study|studies|learning|training|sessions?|classes|assessments?)\b/i.test(
      text,
    )
  )
    return true
  if (
    /\b(?:vijender|pochampally|founder|alumnus|alumni|learner|graduate|student)\b/i.test(
      text,
    ) &&
    /\b(?:when|where|did|was|before|previous|who|got|landed|became)\b/i.test(
      text,
    )
  )
    return true
  if (
    !jobs &&
    /\b(?:problem statement|demo day|project sessions?|ta hours|weekly assessments?|hackathon|registrations?|participant guide)\b/i.test(
      text,
    )
  )
    return true
  if (!jobs && !searching) {
    if (
      /\b(?:teaches|syllabus|lectures?|instructor|langgraph|rag|mcp|langchain|office hours|teaching assistants?)\b/i.test(
        text,
      ) &&
      /^(?:(?:can|could|would) you |please )?(?:explain|what|who|where|how|when|which|does|is|can|describe)\b/i.test(
        text.trim(),
      ) &&
      !/\b(?:job|listing|role|candidate|this one|that one|resume|résumé|cv)\b/i.test(
        text,
      )
    )
      return true
    if (
      /\b(?:accelerator|program|cohort|plan|mentorship|standard|placement support|curriculum|classes|project|week \d+|mba|talent hunt|alumnx|workshops?)\b/i.test(
        previous,
      ) &&
      /^(?:and )?(?:(?:does|do|can|is|are|would|will|did|has|have) (?:that|it|this|those|they|these|i also|we also)\b|(?:what|which|who|how|where|when|do|does)\b.*\b(?:they|that|him|its|this|recordings?|participants?|weeks?|classes|plans?|lessons?|curriculum|course)\b)/i.test(
        text.trim(),
      ) &&
      !/\b(?:openings?|remote|hybrid|salary|vacancies|looking for|(?:that|this) one|listing|employer|shortlist|company hiring)\b/i.test(
        text,
      )
    )
      return true
  }
  if (
    !jobs &&
    /\balumnx\b/i.test(text) &&
    /\b(?:what|how|when|who|why|where|which|does|can|tell me)\b/i.test(text) &&
    !/\b(?:this|that) (?:one|job|role)\b/i.test(text)
  )
    return true
  if (
    jobs &&
    /\b(?:study|studying|learn|learning|attend|classes)\b/i.test(text) &&
    /\b(?:alongside|balance|while|full[- ]time|part[- ]time)\b/i.test(text)
  )
    return true
  return false
}

const curriculumQuestion = ({ text, jobs }: Context) => {
  if (
    !jobs &&
    ((/\b(?:cover(?:s|ed|ing)?|teach(?:es|ing)?|learn)\b/i.test(text) &&
      /\b(?:do|does|when|where|is|are|can|will|what|which)\b/i.test(text)) ||
      /\bstandard (?:plan|track|package|tier)\b/i.test(text) ||
      (/\bstandard\b/i.test(text) &&
        /\b(?:how much|pay|price|costs?)\b/i.test(text)))
  )
    return true
  if (
    /\b(programs?|courses?|curriculum|tuition|syllabus|cohort|accelerator|mentorship|alumni|alumnus|what did .{1,80} say|success stor(?:y|ies)|(?:job|role) did|founder|ceo|placement support|lessons?|teach|taught|which week|what week|week [1-6]|talent hunt|orchard agent|capstone|workshops?|corporate training|guarantees?|guaranteed)\b/i.test(
      text,
    )
  )
    return true
  return false
}
