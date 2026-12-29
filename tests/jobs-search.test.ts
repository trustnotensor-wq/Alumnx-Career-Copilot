import { expect, test, mock } from "bun:test"
import { searchJobs } from "@/server/jobs/search"
import { JobsError } from "@/server/jobs/mcp"

const deadline = () => Date.now() + 12000
const archived = await Bun.file(
  "specs/implementation-plan/alumnx-career-copilot/two-cities.json",
).json()
const keyword = archived.observedResponses.find(
  (item: { method: string }) => item.method === "search_jobs_by_keyword",
)
const response = { content: [{ type: "text", text: keyword.text }] }

test("keyword discovery keeps the portal's order and date without asserting eligibility", async () => {
  const call = mock(async () => response)
  const until = deadline()
  const result = await searchJobs(call, "Find AI Engineer jobs", until)
  expect(call).toHaveBeenCalledWith(
    "search_jobs_by_keyword",
    { keyword: "AI Engineer", topN: 5 },
    until,
  )
  expect(result.cards).toEqual([
    "0beb6caa",
    "c84766ba",
    "6767d016",
    "6d47c2c5",
    "db5d083d",
  ])
  expect(result.jobs[0]).toMatchObject({
    company: null,
    experience: "2-10 yrs",
    method: "search_jobs_by_keyword",
  })
  expect(
    result.jobs.every((j) => j.retrievedAt === result.jobSearch?.retrievedAt),
  ).toBeTrue()
  expect(result.reply).toContain("5")
  expect(result.reply).not.toMatch(/qualified|good fit|recommended/i)
})

test("a vague or private request never leaves the application", async () => {
  const call = mock(async () => response)
  for (const text of ["Find jobs", "Find jobs for me at someone@example.com"]) {
    const result = await searchJobs(call, text, deadline())
    expect(result.clarification).toContain("role")
    expect(result.jobs).toEqual([])
  }
  expect(call).not.toHaveBeenCalled()
})

test("empty, malformed, throttled, lost and timed out searches have distinct outcomes", async () => {
  for (const [response, status, phrase] of [
    ['No active jobs found matching "AI Engineer".', "empty", /no active/i],
    ["Unexpected provider output", "malformed", /couldn.t verify/i],
    [new JobsError("busy"), "busy", /busy/i],
    [new Error("secret"), "unavailable", /unavailable/i],
    [new JobsError("timeout"), "timeout", /time/i],
  ] as const) {
    const result = await searchJobs(
      async () => {
        if (response instanceof Error) throw response
        return response
      },
      "Find AI Engineer jobs",
      deadline(),
    )
    expect(result.jobSearch?.status).toBe(status)
    expect(result.reply).toMatch(phrase)
    expect(result.reply).not.toContain("secret")
    expect(result.jobs).toEqual([])
  }
})

test("keep uncertain locations separate, never silently widen a city or mode", async () => {
  const query = async (text: string) =>
    searchJobs(async () => response, text, deadline())
  const city = await query("Find AI Engineer jobs in Bengaluru")
  expect(city.cards).toEqual(["6767d016", "c84766ba", "db5d083d"])
  expect(city.jobs[1].unconfirmed).toEqual(["Bengaluru"])
  expect(city.reply).toContain("Bengaluru")
  expect((await query("Find remote AI Engineer jobs")).cards).toEqual([
    "c84766ba",
  ])
  expect(
    (await query("Find onsite AI Engineer jobs in Chennai")).jobSearch?.status,
  ).toBe("filtered")
})

test("partial portal responses surface skipped links and missing fields", async () => {
  const result = await searchJobs(
    async () => ({
      jobs: [
        { title: "Developer", url: "https://alumnx.com/jobs/abc?q=1" },
        { title: "Unsafe", url: "http://alumnx.com/jobs/def" },
      ],
    }),
    "Find hybrid developer jobs",
    deadline(),
  )
  expect(result.jobs[0].unconfirmed).toEqual(["hybrid"])
  expect(result.reply).toMatch(/skipped/i)
})

test("annotated Bengaluru matches and unknown N/A remains for confirmation", async () => {
  const result = await searchJobs(
    async () => ({
      jobs: [
        { title: "Analyst", url: "https://alumnx.com/jobs/a", location: "N/A" },
        {
          title: "Analyst",
          url: "https://alumnx.com/jobs/b",
          location: "Bangalore (Hybrid)",
        },
      ],
    }),
    "Find Analyst jobs in Bengaluru",
    deadline(),
  )
  expect(result.cards).toEqual(["b", "a"])
  expect(result.jobs[1].unconfirmed).toEqual(["Bengaluru"])
})
