import { expect, test } from "bun:test"
import { compareJobs } from "@/server/jobs/compare"
import { analyzeGaps, gapSummary } from "@/server/jobs/gaps"
import { shortlist } from "@/server/jobs/shortlist"
import { savedPool } from "@/server/jobs/preferences"
import { extractResume } from "@/server/profile/extract"

const sample = await Bun.file(
  "specs/implementation-plan/alumnx-career-copilot/two-cities.json",
).json()
const profile = { ...extractResume(sample.candidate.resumeText), revision: 2 }
const source = await shortlist(
  async (method) =>
    sample.observedResponses.find(
      (row: { method: string }) => row.method === method,
    ).text,
  sample.conversation[0].user,
  Date.now() + 5000,
  null,
  profile,
)
const first = source.jobSearch!.query
const { jobs } = compareJobs(savedPool(source), profile, first, {
  ...first,
  city: "Bengaluru or Hyderabad",
})

test("two-city shortlist has one shared unverified skill and three tied single mentions", () => {
  const report = analyzeGaps(jobs, profile)
  expect(report.revision).toBe(2)
  expect(report.gaps[0]).toEqual({
    skill: "LangGraph",
    mentioned: ["7896e8d9", "4840f21c"],
    required: [],
  })
  expect(
    report.gaps
      .slice(1)
      .map((g) => g.skill)
      .sort(),
  ).toEqual(["MCP", "SQL", "pytest"])
  expect(report.matched.map((fact) => fact.value).sort()).toEqual([
    "FastAPI",
    "LangChain",
    "Python",
  ])
  expect(report.unknown).toEqual([])
  const summary = gapSummary(report, true)
  expect(summary).toMatch(/LangGraph.*2 of 2 selected jobs/)
  expect(summary).toMatch(/résumé/)
  expect(summary).not.toMatch(/you lack|you have no|you don.t know/i)
})

test("one vote per requisition and skill, with required taking precedence over mere mentions", () => {
  const a = {
    ...jobs[0],
    skills: ["LLM", "LLMs", "SQL", "Postgres"],
    requiredSkills: ["LLM", "llms"],
  }
  const b = { ...jobs[1], skills: ["LLMs", "SQL", "sql", "PostgreSQL"] }
  const report = analyzeGaps([a, b, a], profile)
  expect(report.jobs.map((job) => job.id)).toEqual([a.id, b.id])
  expect(report.gaps).toEqual([
    { skill: "LLM", required: [a.id], mentioned: [b.id] },
    { skill: "SQL", required: [], mentioned: [a.id, b.id] },
  ])
  expect(report.matched.map((fact) => fact.value)).toEqual(["PostgreSQL"])
  const summary = gapSummary(report, true)
  expect(summary).toMatch(/tie/i)
  expect(summary).toContain("LLM")
  expect(summary).toContain("SQL")
  expect(summary).toMatch(/1 required.*1 mentioned/)
  expect(summary).toMatch(/0 required.*2 mentioned/)
  expect(gapSummary(report, false)).not.toMatch(/start with/i)
})

test("unknown skill lists stay in the denominator, without inferring skills from titles or stale reasons", () => {
  const a = { ...jobs[0], title: "Kubernetes Engineer", skills: null }
  const b = { ...jobs[1], skills: ["Python"] }
  const report = analyzeGaps([a, b], profile)
  expect(report.unknown).toEqual([a.id])
  expect(report.gaps).toEqual([])
  expect(report.matched.map((fact) => fact.value)).toEqual(["Python"])
  expect(gapSummary(report, true)).toMatch(/unknown.*1 of 2 selected jobs/i)
  const sparse = analyzeGaps([a, { ...b, skills: ["SQL"] }], profile)
  expect(gapSummary(sparse, true)).toMatch(
    /SQL.*1 of 2 selected jobs.*unknown/i,
  )
  expect(gapSummary(analyzeGaps([], profile), true)).toMatch(/select/i)
  expect(gapSummary(analyzeGaps([b], profile), true)).toMatch(/résumé/)
})

test("forged skill, unrelated span, and negative offsets never erase a gap", () => {
  const python = profile.skills.find((fact) => fact.value === "Python")!
  const forged = { ...python, value: "Kubernetes" }
  const report = analyzeGaps(
    [{ ...jobs[0], skills: ["Kubernetes", "Python"] }],
    {
      ...profile,
      skills: [
        forged,
        { ...python, start: python.start - python.excerpt.length },
      ],
    },
  )
  expect(report.matched).toEqual([])
  expect(report.gaps.map((g) => g.skill)).toEqual(["Kubernetes", "Python"])
})

test("the priority rationale explains observed demand without claiming the candidate lacks a skill", () => {
  const reply = gapSummary(analyzeGaps(jobs, profile), true)
  expect(reply).toMatch(/appears in the most|most frequent|most widely/i)
  expect(reply).toMatch(/already know|may have|may know/i)
})
