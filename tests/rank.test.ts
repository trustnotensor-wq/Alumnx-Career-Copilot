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
