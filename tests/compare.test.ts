import { expect, test } from "bun:test"
import { compareJobs, describeQuery } from "@/server/jobs/compare"
import { normalizeJobs, type Job } from "@/server/jobs/normalize"
import { rankJobs } from "@/server/jobs/rank"
import { extractResume } from "@/server/profile/extract"

const scenario = await Bun.file(
  "specs/implementation-plan/alumnx-career-copilot/two-cities.json",
).json()
const pool: Job[] = scenario.observedResponses.flatMap(
  ({ text, method }: { text: string; method: Job["method"] }) =>
    normalizeJobs(text, method, scenario.sampleDateIST).jobs,
)
const profile = { ...extractResume(scenario.candidate.resumeText), revision: 1 }
const before = { keyword: "AI Engineer", city: "Bengaluru", mode: null }
const after = { ...before, city: "Bengaluru or Hyderabad" }
const ids = (jobs: Job[]) => jobs.map((job) => job.id)

test("both cities qualify independently without loosening location or experience checks", () => {
  const { fits, uncertain, excluded } = rankJobs(pool, profile, after)
  expect(ids(fits).sort()).toEqual(["4840f21c", "7896e8d9"])
  expect(ids(uncertain).sort()).toEqual(
    ["f48c609b", "57937cd2", "c84766ba", "db5d083d", "7e2ea04a"].sort(),
  )
  expect(ids(excluded)).toEqual(["0beb6caa", "6767d016", "6d47c2c5"])
})

test("preview rechecks the saved pool, admits DataBeat and keeps senior roles separate from unknowns", () => {
  const snapshot = rankJobs(pool, profile, before)
  const saved = [...snapshot.fits, ...snapshot.uncertain, ...snapshot.excluded]
  const original = structuredClone(saved)
  const { jobs, comparison } = compareJobs(saved, profile, before, after)
  expect(saved).toEqual(original)
  expect(ids(jobs)).toEqual(["7896e8d9", "4840f21c"])
  expect(jobs[0].concerns.join(" ")).not.toContain("requested Bengaluru")
  expect(comparison.before).toBe("AI Engineer · Bengaluru")
  expect(comparison.after).toBe("AI Engineer · Bengaluru or Hyderabad")
  expect(comparison.added).toHaveLength(1)
  expect(comparison.added[0]).toMatch(
    /AI Automation Engineer.*DataBeat.*Location.*Hyderabad/,
  )
  expect(comparison.removed).toEqual([])
  expect(comparison.blocked).toHaveLength(3)
  expect(comparison.blocked.join("\n")).toMatch(
    /Senior AI Engineer.*Hyderabad.*7\+ yrs.*2 years/,
  )
  expect(comparison.unresolved).toHaveLength(5)
  expect(comparison.unresolved.join("\n")).toMatch(
    /Kutlerri.ai.*India.*Bengaluru or Hyderabad/,
  )
  expect(describeQuery({ ...before, preferredMode: "remote" })).toContain(
    "preferably remote",
  )
})

test("undo removes DataBeat because of location and restores the exact Qualcomm result", () => {
  const { jobs, comparison } = compareJobs(pool, profile, after, before)
  expect(jobs).toEqual(rankJobs(pool, profile, before).fits)
  expect(comparison.removed).toHaveLength(1)
  expect(comparison.removed[0]).toMatch(
    /DataBeat.*Location.*Hyderabad.*Bengaluru/,
  )
  expect(comparison.blocked.join(" ")).not.toContain("DataBeat")
  expect(comparison.added).toEqual([])
})

test("relaxing work mode shows the original mode, including missing values, and preserves portal order across reconstructed pools", () => {
  const roles = ["z", "a", "first", "fourth"].map((id, index) => ({
    ...pool[1],
    id,
    url: "https://alumnx.com/jobs/" + id,
    portalOrder: [1, 1, 0, 2][index],
    company: id,
    mode: ["office", "office", null, "remote"][index],
  }))
  const remote = { ...before, mode: "remote" as const }
  const { jobs, comparison } = compareJobs(roles, profile, remote, before)
  expect(ids(jobs)).toEqual(["first", "a", "z"])
  expect(
    compareJobs([...roles].reverse(), profile, remote, before).jobs,
  ).toEqual(jobs)
  expect(comparison.added).toHaveLength(3)
  expect(comparison.added[0]).toMatch(/Work mode.*unknown/)
  expect(comparison.added[1]).toMatch(/Work mode.*office/)
  expect(comparison.removed).toEqual([])
})
