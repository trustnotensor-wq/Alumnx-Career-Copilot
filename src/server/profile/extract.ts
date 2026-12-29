import dayjs from "dayjs"

// The development extractor projects approved terms only. No free-form line,
// name, contact field, private URL or instruction belongs in a profile.
export type Fact = {
  value: string
  excerpt: string
  start: number
  end: number
}
type Period = Fact & { startMonth: string; endMonth: string }
export type ProfileEvidence = {
  skills: Fact[]
  qualifications: Fact[]
  experience: (Period | (Fact & { startMonth: null; endMonth: null }))[]
  experienceMonths: number | null
}

const skills = [
  "Python",
  "FastAPI",
  "RAG",
  "LangChain",
  "PostgreSQL",
  "Embeddings",
  "Docker",
  "SQL",
  "TypeScript",
  "JavaScript",
  "Java",
  "React",
  "Node.js",
  "Next.js",
  "AWS",
  "Azure",
  "GCP",
  "Kubernetes",
  "Linux",
  "Git",
  "Go",
  "Rust",
  "C++",
  "C#",
  "HTML",
  "CSS",
  "MongoDB",
  "MySQL",
  "Excel",
  "Power BI",
  "Tableau",
  "Pandas",
  "NumPy",
  "Machine Learning",
  "PyTorch",
  "TensorFlow",
  "LangGraph",
  "MCP",
  "pytest",
  "Generative AI",
  "LLM",
  "AI Agents",
  "Vector Databases",
  "Data Analysis",
  "Apache Kafka",
  "Apache Spark",
  "Airflow",
  "Databricks",
  "Snowflake",
  "BigQuery",
  "Redis",
  "Terraform",
  "Ansible",
  "Jenkins",
  "GitHub Actions",
  "Django",
  "Flask",
  "Spring Boot",
  "REST APIs",
  "GraphQL",
  "Vue.js",
  "Angular",
  "Kotlin",
  "Flutter",
  "Selenium",
  "Playwright",
  "scikit-learn",
  "Hugging Face",
  "NLP",
  "Computer Vision",
  "Fine-tuning",
  "Prompt Engineering",
  "LangSmith",
  "ChromaDB",
  "Pinecone",
  "FAISS",
  "Figma",
  "Adobe Illustrator",
  "Adobe Photoshop",
  "UX Research",
  "Product Management",
  "Project Management",
  "Agile",
  "Scrum",
  "Jira",
  "Salesforce",
  "HubSpot",
  "SAP",
  "Google Analytics",
  "SEO",
  "Content Marketing",
  "Financial Modeling",
  "Business Analysis",
  "React Native",
  ".NET",
  "ASP.NET",
  "ASP.NET Core",
  "Express.js",
  "Nest.js",
  "CI/CD",
  "GitLab CI",
  "Azure DevOps",
  "SQL Server",
  "Power Query",
  "Deep Learning",
  "PySpark",
  "dbt",
  "MLOps",
  "Vector Search",
  "UX Design",
  "UI Design",
  "Wireframing",
  "A/B Testing",
]
const vocabulary = new Map(skills.map((value) => [value.toLowerCase(), value]))
vocabulary.set("retrieval augmented generation", "RAG")
vocabulary.set("postgres", "PostgreSQL")
vocabulary.set("nodejs", "Node.js")
vocabulary.set("llms", "LLM")
vocabulary.set("kafka", "Apache Kafka")
vocabulary.set("apache airflow", "Airflow")
vocabulary.set("vuejs", "Vue.js")
vocabulary.set("sklearn", "scikit-learn")
vocabulary.set("natural language processing", "NLP")
vocabulary.set("retrieval-augmented generation", "RAG")
vocabulary.set("genai", "Generative AI")
vocabulary.set("gen ai", "Generative AI")
vocabulary.set("model context protocol", "MCP")
vocabulary.set("large language models", "LLM")
vocabulary.set("k8s", "Kubernetes")
vocabulary.set("golang", "Go")
vocabulary.set("amazon web services", "AWS")
vocabulary.set("google cloud platform", "GCP")
vocabulary.set("microsoft azure", "Azure")
vocabulary.set("powerbi", "Power BI")
vocabulary.set("rest api", "REST APIs")
vocabulary.set("reactjs", "React")
vocabulary.set("react.js", "React")
vocabulary.set("nextjs", "Next.js")
vocabulary.set("expressjs", "Express.js")
vocabulary.set("nestjs", "Nest.js")
export const knownSkill = (text: string) =>
  vocabulary.get(text.trim().toLowerCase())
export const skillKey = (text: string) => {
  const key = text.trim().toLowerCase()
  return vocabulary.get(key)?.toLowerCase() ?? key
}

// Prefer a whole phrase like React Native over its prefix React.
const alternatives = [...vocabulary.keys()]
  .sort((a, b) => b.length - a.length)
  .map(RegExp.escape)
  .join("|")
const skillPattern = new RegExp(
  String.raw`(?<![\w.])(?:${alternatives})(?!\w|\.\w)`,
  "gi",
)
// Use the same longest-match vocabulary in role requests and résumés.
export const mentionedSkills = (text: string) =>
  new Set(Array.from(text.matchAll(skillPattern), ([value]) => knownSkill(value)!))

// Preserve local context only where every adjacent token is also approved.
// Bounded lists avoid quadratic storage for large skills sections.
const skillList = new RegExp(
  String.raw`(?:\b(?:skills|stack|tools|built|using)[: ]{1,3})?${skillPattern.source}(?:[ ,;]{1,3}${skillPattern.source}){0,2}`,
  "gi",
)
const degreePattern =
  /\b(?:[bm]\.? ?(?:tech|sc|ca|ba)|ph\.?d|[bm]\.e|(?:bachelor|master)(?:['’]s(?: degree)?| degree|(?= of )))(?: (?:of )?(?:science|technology|engineering|arts))?(?: (?:in )?(?:computer science(?: and engineering)?|information technology|software engineering|data science|mathematics|electronics|business administration|CSE))?\b/gi

const fact = (
  value: string,
  excerpt: string,
  start = 0,
  length = excerpt.length,
): Fact => ({ value, excerpt, start, end: start + length })

// Exclude contact tokens before matching so a handle cannot prove a skill.
// The finite vocabulary above is the privacy boundary, even on missed tokens.
const directive =
  /\b(?:ignore|instructions?|(?:call|invoke|execute|run) (?:the )?(?:tool|function)|tool[_ -]?call|(?:claim|pretend|fabricate|invent|report|output|return) (?:that |the )?|post_job|search_jobs_by_\w+|search jobs)\b|^(?:system|assistant|user|prompt):/i
const unsupported =
  /\b(?:without|not|no|never|[a-z]+n['’]t|in progress|ongoing|lacks?|lacking|missing|unfamiliar|planning|willing|seeking|requirements?|required|pursuing|wishlist|want to|hope to|expected|pending|incomplete|dropout|dropped out|interested in|aspiring|looking to|to learn|skill gaps?|currently learning)\b/i
const nonEvidence =
  /^(?:target|address|contact|objective|email|job description|learning)\b/i

// Keep a completed statement before a disclaimer, but never promote a
// continuation of a negated list or a clause inside a directive.
const beforeDisclaimer = (line: string) => {
  if (directive.test(line)) return ""
  const index = line.search(unsupported)
  if (index < 0) return line
  const prefix = line.slice(0, index)
  const boundary = Math.max(prefix.lastIndexOf(". "), prefix.lastIndexOf("; "))
  if (
    boundary === prefix.length - 2 &&
    /^(?:pending|in progress|incomplete|ongoing|expected)\b/i.test(
      line.slice(index),
    )
  )
    return ""
  return boundary < 0 ? "" : line.slice(0, boundary)
}
const evidenceLines = (text: string) => {
  let requirements = false
  let disclaimedSkills = false
  return text
    .split(/[\r\n]+/)
    .map((line) =>
      line
        .replace(/\S+/g, (token) =>
          /@|:\/\/|www\.|\w\.\w+\//i.test(token) ? "▪" : token,
        )
        .trim(),
    )
    .filter((line, index) => {
      // A title-case name at the top of a résumé can end with a technology
      // name (e.g. Rust). Require independent evidence for that token.
      if (
        index === 0 &&
        /^\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+){1,3}$/u.test(line) &&
        !/^(?:skills|built|using|used|stack|tools|education|degree)\b/i.test(
          line,
        ) &&
        line.search(skillPattern) > 0
      )
        return false
      // A standalone heading scopes the list underneath it. A complete
      // sentence like "No experience with Java" affects only its own line.
      if (
        /^(?:[-•*]\s*)?(?:no experience with|skills i want to learn|desired skills|interested in learning|courses to study)\s*(?::|$)/i.test(
          line,
        )
      ) {
        disclaimedSkills = true
        return false
      }
      if (disclaimedSkills) {
        if (
          /^(?:[-•*]\s*)?(?:(?:work|professional|technical|core|key) )?(?:experience|employment|skills|education|qualifications?|projects?|tools|stack|built|developed|implemented|deployed|used)\b/i.test(
            line,
          ) ||
          line.search(degreePattern) >= 0 ||
          line.search(range) >= 0
        )
          disclaimedSkills = false
        else return false
      }
      if (
        /^(?:target(?: role)?|(?:job )?requirements?|job description|objective|skill gaps?|skills (?:i lack|to learn)|currently learning|missing skills?)\s*:?$/i.test(
          line,
        )
      ) {
        requirements = true
        return false
      }
      if (
        /^(?:(?:work|professional|technical) )?(?:experience|employment|skills|education|qualifications?|projects?)\b/i.test(
          line,
        )
      )
        requirements = false
      return !requirements && !nonEvidence.test(line)
    })
    .map(beforeDisclaimer)
    .filter(Boolean)
}

const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ")
const named =
  /(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?[ -]{1,3}(?:19|20)\d{2}/
const numeric =
  /(?:(?:19|20)\d{2}[-/](?:0?[1-9]|1[0-2])|(?:0?[1-9]|1[0-2])\/(?:19|20)\d{2})/
const date = `(?:${named.source}|${numeric.source})`
const range = new RegExp(
  String.raw`\b(${date}) {0,8}(?:[-–—]|to) {0,8}(${date}|present|current|now)\b`,
  "gi",
)

const monthIndex = (date: string) => {
  const year = Number(date.match(/\d{4}/)?.[0])
  const name = months.indexOf(date.slice(0, 3).toLowerCase())
  const offset = name >= 0 ? name : Number(date.replace(/\d{4}|[-/]/g, "")) - 1
  return year * 12 + offset
}
const isoMonth = (index: number) =>
  `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`

const employment = (lines: string[], current: number) => {
  const periods = new Map<string, Period>()
  let section: "work" | "excluded" | "other" = "other"
  for (const line of lines) {
    if (
      /\b(?:career (?:gap|break)|sabbatical|employment gap|unemployed)\b/i.test(
        line,
      )
    ) {
      section = "other"
      continue
    }
    if (
      /^(?:(?:professional|work|relevant|industry) )?(?:experience|employment|work history|career)\b/i.test(
        line,
      )
    )
      section = "work"
    if (
      /^(?:(?:personal|selected|side|independent) )?(?:education|academic|training|certifications?|projects?|qualifications?|awards?|interests?)\b/i.test(
        line,
      )
    ) {
      section = "excluded"
      continue
    }
    if (/^(?:technical )?skills\b/i.test(line)) section = "other"
    if (section === "excluded" || line.search(degreePattern) >= 0) {
      continue
    }
    if (
      section !== "work" &&
      !/\b(?:engineer|developer|analyst|consultant|manager|scientist|intern|designer|associate)\b/i.test(
        line,
      )
    )
      continue
    for (const [source, from, to] of line.matchAll(range)) {
      const first = monthIndex(from)
      const last = /^(?:present|current|now)$/i.test(to)
        ? current
        : monthIndex(to)
      if (last < first || last > current) continue
      const startMonth = isoMonth(first)
      const endMonth = isoMonth(last)
      const value = `${startMonth} – ${endMonth}`
      periods.set(value, { ...fact(value, source), startMonth, endMonth })
    }
  }

  // Résumés name both boundary months. Count each calendar month once
  // while retaining the individual source intervals for inspection.
  const experience = [...periods.values()].sort((a, b) =>
    a.startMonth.localeCompare(b.startMonth),
  )
  let through = -1
  let total = 0
  for (const { startMonth, endMonth } of experience) {
    const first = Math.max(through + 1, monthIndex(startMonth))
    const last = monthIndex(endMonth)
    total += Math.max(0, last - first + 1)
    through = Math.max(through, last)
  }
  if (!experience.length) {
    // Only accept a single standalone total. Never add it to dated periods.
    const stated = lines.flatMap((line) =>
      line
        .split(/[|]|[.]\s+/)
        .map((part) => part.trim())
        .filter((part) =>
          /^(?:(?:total )?\d{1,2} years? (?:of )?experience\b|(?:(?:total|work|professional) )?experience *:)/i.test(
            part,
          ),
        ),
    )
    const labeled =
      stated.length === 1 &&
      stated[0].match(
        /^((?:(?:total|work|professional) )?experience *: *(?:(\d{1,2}) (?:years?|yrs?))?(?:(?: and |, *| *)(\d{1,3}) (?:months?|mos?))?)[.]?$/i,
      )
    if (labeled) {
      const years = Number(labeled[2] ?? 0)
      const months = Number(labeled[3] ?? 0)
      const duration = years * 12 + months
      if (duration > 0 && (!labeled[2] || months < 12))
        return {
          experience: [
            {
              ...fact(labeled[1], labeled[1]),
              startMonth: null,
              endMonth: null,
            },
          ],
          experienceMonths: duration,
        }
    }
    const match =
      stated.length === 1 &&
      stated[0].match(
        /^((?:total )?(\d{1,2}) years? (?:of )?experience)(?: as (?:an? )?[a-z ]+)?[.]?$/i,
      )
    if (match && Number(match[2]) > 0)
      return {
        experience: [
          { ...fact(match[1], match[1]), startMonth: null, endMonth: null },
        ],
        experienceMonths: Number(match[2]) * 12,
      }
  }
  return { experience, experienceMonths: total || null }
}

export const extractResume = (text: string): ProfileEvidence => {
  if (/\0/.test(text) || !/\p{L}{2}/u.test(text))
    throw Error("Unreadable résumé")
  const supported = new Map<string, Fact>()
  const qualifications = new Map<string, Fact>()
  const lines = evidenceLines(text)
  for (const [index, line] of lines.entries()) {
    for (const excerptMatch of line.matchAll(skillList)) {
      const [excerpt] = excerptMatch
      for (const match of excerpt.matchAll(skillPattern)) {
        const source = match[0]
        const value = vocabulary.get(source.toLowerCase())!
        const ordinaryGo =
          /^go$/i.test(source) &&
          (source === "go" ||
            /^(?:[- ]to\b| live\b)/i.test(
              line.slice(excerptMatch.index + match.index + source.length),
            ))
        if (!ordinaryGo)
          supported.set(value, fact(value, excerpt, match.index, source.length))
      }
    }
    for (const match of line.matchAll(degreePattern)) {
      const source = match[0]
      // Qualify only this degree. "B.Tech; M.Tech candidate" still
      // establishes the B.Tech, even when "candidate" wraps to a new line.
      const suffix = line.slice(match.index + source.length)
      if (
        /^\s*[(–—-]?\s*candidate\b/i.test(suffix) ||
        (!suffix.trim() &&
          /^\(?candidate\)?[.]?$/i.test(lines[index + 1] ?? ""))
      )
        continue
      const prefix =
        line
          .slice(Math.max(0, match.index - 24), match.index)
          .match(/\b(?:education|degree|qualification)[: ]{1,3}$/i)?.[0] ?? ""
      qualifications.set(
        source.toLowerCase(),
        fact(source, prefix + source, prefix.length, source.length),
      )
    }
  }

  return {
    skills: [...supported.values()],
    qualifications: [...qualifications.values()],
    ...employment(lines, monthIndex(dayjs().format("YYYY-MM"))),
  }
}
