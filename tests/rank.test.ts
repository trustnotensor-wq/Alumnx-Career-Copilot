import { expect, test } from "bun:test"
import { normalizeJobs, type Job } from "@/server/jobs/normalize"
import { rankJobs } from "@/server/jobs/rank"
import { extractResume } from "@/server/profile/extract"

const scenario = await Bun.file(
  "specs/implementation-plan/alumnx-career-copilot/two-cities.json",
).json()
const jobs: Job[] = scenario.observedResponses.flatMap(
  ({ text, method }: { text: string; method: Job["method"] }) =>
    normalizeJobs(text, method, scenario.sampleDateIST).jobs,
)
const query = { keyword: "AI Engineer", city: "Bengaluru", mode: null }
const profile = {
  ...extractResume("Skills: Python, LangChain\nEngineer Jan 2022 - Dec 2023"),
  revision: 2,
}
const ids = (rows: Job[]) => rows.map((row) => row.id)

test("Bengaluru admits only Qualcomm, holds India and Fresher, and explains the senior conflict", () => {
  const { fits, uncertain, excluded } = rankJobs(jobs, profile, query)
  expect(ids(fits)).toEqual(["4840f21c"])
  expect(ids(uncertain).sort()).toEqual(
    ["f48c609b", "57937cd2", "c84766ba", "db5d083d", "7e2ea04a"].sort(),
  )
  expect(ids(excluded)).toEqual([
    "7896e8d9",
    "0beb6caa",
    "6767d016",
    "6d47c2c5",
  ])
  expect(excluded[2].concerns.join(" ")).toMatch(/5-8 yrs.*2 years/)
  expect(uncertain[0].concerns.join(" ")).toContain("Fresher")
  expect(uncertain[1].concerns.join(" ")).toMatch(/India.*Bengaluru/)
  expect(fits[0].reasons).toEqual([
    { field: "skills", value: "Python", fact: profile.skills[0] },
    { field: "skills", value: "LangChain", fact: profile.skills[1] },
    { field: "experience", value: "0-2 yrs", fact: profile.experience[0] },
  ])
  expect(fits[0].concerns.join(" ")).toContain("pytest, LangGraph, MCP")
})

const listing = (id: string, fields: Partial<Job> = {}): Job => ({
  ...jobs[1],
  id,
  title: "AI Engineer",
  url: "https://alumnx.com/jobs/" + id,
  skills: ["Python"],
  ...fields,
})

test("required skills and degrees need proof, listed tags do not, and conflicts outrank unknowns", () => {
  const { fits, uncertain, excluded } = rankJobs(
    [
      listing("skill", { requiredSkills: ["Kubernetes"] }),
      listing("degree", { qualifications: ["PhD"] }),
      listing("disputed", { disputed: ["requiredSkills"] }),
      listing("conflict", { mode: "office", experience: null }),
      listing("supported", {
        requiredSkills: ["LangChain"],
        qualifications: ["B.Tech"],
        skills: ["Python", "pytest"],
      }),
    ].map((job) => ({ ...job, mode: job.mode ?? "remote" })),
    {
      ...profile,
      qualifications: extractResume("Education: B.Tech in Computer Science")
        .qualifications,
    },
    { ...query, mode: "remote" },
  )
  expect(ids(fits)).toEqual(["supported"])
  expect(ids(uncertain)).toEqual(["skill", "degree", "disputed"])
  expect(ids(excluded)).toEqual(["conflict"])
  expect(fits[0].reasons.map((r) => r.field)).toEqual([
    "qualifications",
    "requiredSkills",
    "skills",
    "experience",
  ])
  expect(uncertain[0].concerns.join(" ")).toContain("Kubernetes")
  expect(uncertain[1].concerns.join(" ")).toContain("PhD")
})

test("role, unique skill coverage, explicit preferences, portal order and ID decide ties", () => {
  const candidates = [
    listing("adjacent", { title: "AI Developer" }),
    listing("unrelated", { title: "Sales Manager" }),
    listing("partial", { skills: ["Python", "PYTHON", "SQL"], mode: "remote" }),
    listing("office", { mode: "office" }),
    listing("z", { portalOrder: 1, mode: "remote" }),
    listing("a", { portalOrder: 1, mode: "remote" }),
    listing("first", { portalOrder: 0, mode: "remote" }),
  ]
  const { fits, uncertain } = rankJobs(candidates, profile, {
    ...query,
    preferredMode: "remote",
  })
  expect(ids(fits)).toEqual([
    "first",
    "a",
    "z",
    "office",
    "partial",
    "adjacent",
  ])
  expect(ids(uncertain)).toEqual(["unrelated"])
  expect(fits[4].reasons.filter((r) => r.field === "skills")).toHaveLength(1)
})

test("a skill in the title can support a role but a missing skill list cannot imply full coverage", () => {
  const options = { title: "Python Engineer" }
  const { fits, uncertain } = rankJobs(
    [
      listing("unknown", { ...options, skills: null }),
      listing("known", { ...options, skills: ["Python", "AWS"] }),
      listing("gap", { ...options, experience: null }),
      listing("unrelated", { title: "Engineer", skills: ["Kubernetes"] }),
    ],
    profile,
    { ...query, keyword: "Python Engineer" },
  )
  expect(ids(fits)).toEqual(["known", "unknown"])
  expect(fits[1].reasons[0]).toEqual({
    field: "title",
    value: "Python Engineer",
    fact: profile.skills[0],
  })
  expect(fits[1].concerns.join(" ")).toContain("coverage unknown")
  expect(ids(uncertain)).toEqual(["gap", "unrelated"])
})

test("an actual Python span cannot support a forged Kubernetes fact or eight years", () => {
  const forged = { ...profile.skills[0], value: "Kubernetes" }
  const result = rankJobs(
    [listing("forged", { skills: ["Kubernetes"], experience: "8+ years" })],
    { ...profile, skills: [forged] },
    query,
  )
  expect(result.excluded[0].reasons).toEqual([])
})

test("overlapping tags cannot turn an unrelated occupation into an engineering role", () => {
  const { fits, uncertain } = rankJobs(
    [
      listing("sales", { title: "AI Sales Manager" }),
      listing("adjacent", { title: "Agentic Application Developer" }),
    ],
    profile,
    query,
  )
  expect(ids(uncertain)).toEqual(["sales"])
  expect(ids(fits)).toEqual(["adjacent"])
  expect(fits[0].concerns.join(" ")).toContain("AI Engineer")
})

test("no duration evidence means no experience claim even with a numeric total", () => {
  const { uncertain } = rankJobs(
    [listing("sparse")],
    { ...profile, experience: [] },
    query,
  )
  expect(uncertain[0].concerns.join(" ")).toContain("unknown")
})

test.each([
  ["Python developers", "Python Developer", "Python"],
  ["Front-end engineer", "Frontend Developer", "ReactJS"],
  ["ML Engineer", "Machine Learning Engineer", "PyTorch"],
  ["Full-stack engineers", "Full Stack Developer", "React.js"],
  ["NodeJS developer", "Node.js Engineer", "Node.js"],
  ["Kubernetes Engineer", "K8s Engineer", "K8s"],
] as const)(
  "match %s against title %s without altering the cited portal fields",
  (keyword, title, skill) => {
    const candidate = {
      ...profile,
      skills: extractResume("Technical skills: " + skill).skills,
    }
    const { fits } = rankJobs(
      [listing("match", { title, skills: [skill] })],
      candidate,
      { ...query, keyword },
    )
    expect(fits[0]?.title).toBe(title)
    expect(fits[0]?.reasons[0].value).toBe(skill)
  },
)

test("do not match a lookalike language or a disputed skill based on an unrelated tag", () => {
  const { uncertain } = rankJobs(
    [
      listing("false", { title: "JavaScript Developer", skills: ["Python"] }),
      listing("unknown", {
        title: "Java Developer",
        skills: ["Python", "Java"],
      }),
    ],
    profile,
    { ...query, keyword: "Java" },
  )
  expect(ids(uncertain)).toEqual(["false", "unknown"])
})

test("numeric experience boundaries keep portal wording, unit and direction", () => {
  const cases = [
    ["Min. 2 years", "fits"],
    ["at least 2 years", "fits"],
    ["1 - 3 years of experience", "fits"],
    ["6 months to 2 years", "fits"],
    ["24+ months", "fits"],
    ["up to 1 year", "excluded"],
    ["6 months - 18 months", "excluded"],
    ["minimum 2.5 yrs", "excluded"],
    ["3 months to 2", "uncertain"],
    ["2 years in Python", "uncertain"],
    ["0–1 years preferred", "uncertain"],
    ["Fresher", "uncertain"],
  ] as const
  for (const [experience, verdict] of cases) {
    const result = rankJobs([listing("job", { experience })], profile, query)
    expect(result[verdict][0]?.experience).toBe(experience)
  }
})

test("verbatim city aliases and work mode labels support filters without guessing geography", () => {
  const roles = [
    listing("home", {
      location: "Bengaluru (Bangalore), India",
      mode: "Work from home",
    }),
    listing("alias", { location: "Bangalore (Bengaluru)", mode: "WFH" }),
    listing("country", { location: "Remote - India", mode: "100% Remote" }),
    listing("office", { mode: "WFO" }),
    listing("ambiguous", { mode: "Remote / Hybrid" }),
  ]
  const { fits, uncertain, excluded } = rankJobs(roles, profile, {
    ...query,
    mode: "remote",
  })
  expect(ids(fits)).toEqual(["home", "alias"])
  expect(ids(uncertain)).toEqual(["country", "ambiguous"])
  expect(ids(excluded)).toEqual(["office"])
  expect(fits[0].checks.join(" ")).toContain("Work from home")
  expect(
    ids(
      rankJobs(roles, profile, { ...query, preferredMode: "office" }).fits,
    )[0],
  ).toBe("office")
})

test("recognize explicit degree expansions without guessing field, equivalent degree or graduate status", () => {
  const candidate = {
    ...profile,
    qualifications: extractResume("Education: B.Tech in Computer Science")
      .qualifications,
  }
  const courses = [
    "Bachelor's degree",
    "Bachelor of Technology",
    "B.Tech",
    "Master's degree",
    "Bachelor of Science",
    "Bachelor of Technology in Electronics",
  ]
  const { fits, uncertain } = rankJobs(
    courses.map((course, i) =>
      listing(String(i), { qualifications: [course] }),
    ),
    candidate,
    query,
  )
  expect(ids(fits)).toEqual(["0", "1", "2"])
  expect(ids(uncertain)).toEqual(["3", "4", "5"])
  expect(fits[0].reasons[0]).toEqual({
    field: "qualifications",
    value: "Bachelor's degree",
    fact: candidate.qualifications[0],
  })
})

test("a request for India needs country evidence, while city-only listings remain unconfirmed", () => {
  const roles = [
    listing("explicit", { location: "Bengaluru, India" }),
    listing("nationwide", { location: "Pan-India" }),
    listing("coarse", { location: "Bengaluru" }),
  ]
  const country = rankJobs(roles, profile, { ...query, city: "India" })
  expect(ids(country.fits)).toEqual(["explicit", "nationwide"])
  expect(ids(country.uncertain)).toEqual(["coarse"])
  expect(ids(rankJobs(roles, profile, query).uncertain)).toEqual(["nationwide"])
})

test.each([
  ["Python Developer", "Python"],
  ["React Native Engineer", "React Native"],
  ["NodeJS developers", "Node.js"],
  ["Senior C++ developer", "C++"],
  ["Power BI Analyst", "Power BI"],
] as const)("a related tag alone cannot prove the skill named in %s", (keyword, skill) => {
  const job = listing("needs-skill", { title: keyword, skills: ["SQL", skill] })
  const candidate = (skills: string) => ({
    ...profile,
    skills: extractResume("Skills: " + skills).skills,
  })
  const missing = rankJobs([job], candidate("SQL, React"), { ...query, keyword })
  expect(missing.fits).toEqual([])
  expect(missing.uncertain[0]?.concerns).toContain(
    "Requested skill unverified in your résumé · " + skill,
  )
  const supported = rankJobs([job], candidate("SQL, " + skill), { ...query, keyword })
  expect(ids(supported.fits)).toEqual(["needs-skill"])
})
