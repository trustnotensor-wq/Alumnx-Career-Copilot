import { expect, test } from "bun:test"
import { extractResume } from "@/server/profile/extract"
import { shortlist } from "@/server/jobs/shortlist"

const scenario = await Bun.file(
  "specs/implementation-plan/alumnx-career-copilot/two-cities.json",
).json()
const profile = { ...extractResume(scenario.candidate.resumeText), revision: 2 }
test("two cities uses only approved spans and preserves the complete decision", async () => {
  const calls: unknown[] = []
  const result = await shortlist(
    async (method, args) => {
      calls.push(args)
      return scenario.observedResponses.find(
        (row: { method: string }) => row.method === method,
      ).text
    },
    scenario.conversation[0].user,
    Date.now() + 5000,
    null,
    profile,
  )
  expect(calls).toContainEqual({ keyword: "AI Engineer", topN: 5 })
  expect(JSON.stringify(calls)).not.toMatch(/Candidate|Bengaluru|Target/)
  expect(JSON.stringify(calls)).toContain("LangChain")
  expect(result.cards).toEqual(["4840f21c"])
  expect(result.jobs[0]).toMatchObject({
    company: "Qualcomm",
    url: "https://alumnx.com/jobs/4840f21c",
  })
  expect(result.snapshot?.revision).toBe(2)
  expect(result.snapshot?.uncertain.map((j) => j.id).sort()).toEqual(
    [...scenario.expected.bengaluruOnly.cityUnknown, "7e2ea04a"].sort(),
  )
  expect(result.snapshot?.excluded.map((j) => j.id)).toContain("6767d016")
  expect(result.jobSearch?.query.city).toBe("Bengaluru")
})

test("a new search never silently clears previously confirmed constraints", async () => {
  const prior = {
    keyword: "AI Engineer",
    city: "Bengaluru",
    mode: "hybrid" as const,
  }
  const result = await shortlist(
    async () => ({
      jobs: [
        {
          title: "AI Engineer",
          experience: "2+ years",
          skills: ["Python"],
          location: "Hyderabad",
          mode: "office",
          url: "https://alumnx.com/jobs/abc",
        },
      ],
    }),
    "Find AI Engineer jobs",
    Date.now() + 5000,
    prior,
    profile,
  )
  expect(result.cards).toEqual([])
  expect(result.jobSearch?.query).toEqual(prior)
  expect(result.reply).toContain("Bengaluru")
})
