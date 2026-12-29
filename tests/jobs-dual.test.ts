import { expect, mock, test } from "bun:test"
import { dualSearch } from "@/server/jobs/dual"
import { createJobsClient } from "@/server/jobs/mcp"

const role = "AI Engineer"
const text = "Built Python services"
const keyword = "search_jobs_by_keyword"
const resume = "search_jobs_by_resume"
const listing = {
  id: "req-1",
  company: "Example",
  title: role,
  url: "https://alumnx.com/jobs/one?ref=ai%20search#apply",
}

test("starts both searches independently with only approved arguments and a five-second upper bound", async () => {
  const pending = Promise.withResolvers<unknown>()
  const call = mock(async (method: string, _args: unknown, _until: number) =>
    method === keyword ? pending.promise : [listing],
  )
  const start = Date.now()
  const result = dualSearch(call, role, text, start + 12000)
  expect(call).toHaveBeenCalledTimes(2)
  expect(call).toHaveBeenCalledWith(
    keyword,
    { keyword: role, topN: 5 },
    expect.any(Number),
  )
  expect(call).toHaveBeenCalledWith(
    resume,
    { resumeText: text, topN: 5 },
    expect.any(Number),
  )
  expect(
    call.mock.calls.every(([, , until]) => until <= Date.now() + 5000),
  ).toBeTrue()
  pending.resolve([])
  const snapshot = await result
  expect(snapshot.unavailable).toBeFalse()
  expect(snapshot.jobs[0].url).toBe(listing.url)
  expect(Date.parse(snapshot.retrievedAt)).toBeGreaterThanOrEqual(start)
  expect(snapshot.coverage).toMatch(/keyword.*résumé/i)
})

test.each([keyword, resume])(
  "%s failure keeps the other source and labels partial coverage",
  async (failed) => {
    const result = await dualSearch(
      async (method) => {
        if (method !== failed) return [listing]
        if (method === resume) throw Error("private error")
        return "bad response"
      },
      role,
      text,
    )
    expect(result.jobs).toHaveLength(1)
    expect(result.jobs[0].method).not.toBe(failed)
    expect(result.coverage).toMatch(/partial/i)
    expect(result.coverage).toContain(
      failed === keyword
        ? "keyword search unavailable"
        : "résumé search unavailable",
    )
    expect(JSON.stringify(result)).not.toContain("private")
    expect(result.unavailable).toBeFalse()
  },
)

test("both failures are unavailable but two successful empty searches are not", async () => {
  const down = await dualSearch(async () => null, role, text)
  expect(down.unavailable).toBeTrue()
  expect(down.jobs).toEqual([])
  expect(down.coverage).toMatch(/unavailable/i)
  const none = await dualSearch(async () => [], role, text)
  expect(none.unavailable).toBeFalse()
  expect(none.jobs).toEqual([])
})

test("same employer, distinct requisitions, exact URLs and all original fields survive reconciliation", async () => {
  const second = { ...listing, id: "req-2", url: "https://alumnx.com/jobs/two" }
  const { jobs } = await dualSearch(
    async (method) =>
      method === keyword
        ? [{ ...listing, mode: "office", experience: "0-2 yrs" }, second]
        : [
            { ...second, id: undefined, skills: ["SQL"] },
            {
              ...listing,
              url: "https://alumnx.com/jobs/one?ref=resume",
              mode: "remote",
              skills: ["Python"],
            },
          ],
    role,
    text,
  )
  expect(jobs.map((job) => job.id)).toEqual(["req-1", "req-2"])
  expect(jobs[0]).toMatchObject({
    mode: null,
    experience: "0-2 yrs",
    url: listing.url,
    skills: ["Python"],
    disputed: ["mode"],
    portalOrder: 0,
  })
  expect(
    jobs[0].sources?.map((job) => [job.method, job.mode, job.url]),
  ).toEqual([
    [keyword, "office", listing.url],
    [resume, "remote", "https://alumnx.com/jobs/one?ref=resume"],
  ])
  expect(jobs[1].skills).toEqual(["SQL"])
})

test("a third copy from another search cannot restore disputed experience", async () => {
  const entry = { ...listing, experience: "1 year" }
  const result = await dualSearch(
    async (method) =>
      method === keyword
        ? [entry, { ...entry, experience: "5 years" }]
        : [entry],
    role,
    text,
  )
  expect(result.jobs[0].experience).toBeNull()
  expect(result.jobs[0].sources).toHaveLength(3)
})

test("required skills and qualifications remain separate from listed tags across MCP shapes", async () => {
  const { jobs } = await dualSearch(
    async (method) =>
      method === keyword
        ? [
            {
              ...listing,
              requiredSkills: ["Python"],
              requiredQualifications: ["B.Tech"],
            },
          ]
        : "1. **AI Engineer** at Example\n   Skills: LangGraph | Required skills: Python | Required qualifications: B.Tech\n   Apply: " +
          listing.url,
    role,
    text,
  )
  expect(jobs).toHaveLength(1)
  expect(jobs[0]).toMatchObject({
    skills: ["LangGraph"],
    requiredSkills: ["Python"],
    qualifications: ["B.Tech"],
    disputed: [],
  })
  expect(jobs[0].sources?.[1].requiredSkills).toEqual(["Python"])
})

test("return contradictory titles for confirmation and preserve separate explicit IDs at one employer", async () => {
  const { jobs } = await dualSearch(
    async (method) =>
      method === keyword
        ? [listing, { ...listing, id: "another-id" }]
        : [{ ...listing, title: "AI Lead" }],
    role,
    text,
  )
  expect(jobs.map(({ id }) => id)).toEqual(["req-1", "another-id"])
  expect(jobs[0].disputed).toContain("title")
  expect(jobs[0].sources?.map(({ title }) => title)).toEqual([role, "AI Lead"])
})

test("empty requirements are not disagreements and reordered skill lists retain evidence", async () => {
  const { jobs } = await dualSearch(
    async (method) => [
      {
        ...listing,
        requiredSkills: [],
        skills: method === keyword ? ["SQL", "Python"] : ["Python", "SQL"],
      },
    ],
    role,
    text,
  )
  expect(jobs[0].disputed).toEqual([])
  expect(jobs[0].skills).toEqual(["SQL", "Python"])
})

test("a stalled adapter cannot delay a usable result beyond the turn deadline", async () => {
  const result = await dualSearch(
    async (method) => (method === resume ? new Promise(() => {}) : [listing]),
    role,
    text,
    Date.now() + 20,
  )
  expect(result.jobs[0].url).toBe(listing.url)
  expect(result.coverage).toContain("résumé search unavailable")
}, 300)

test.each([30, 50])(
  "burst of %i dual searches shares four MCP slots across clients",
  async (size) => {
    let opened = 0
    const gate = Promise.withResolvers<void>()
    const searches = Array.from({ length: size }, (_, i) => {
      const client = createJobsClient(
        "https://example.invalid",
        async (_, init) => {
          const { method, id } = JSON.parse(String(init.body))
          if (method === "initialize") {
            opened++
            await gate.promise
            return Response.json({
              jsonrpc: "2.0",
              id,
              result: { protocolVersion: "2025-06-18" },
            })
          }
          if (method === "notifications/initialized")
            return new Response(null, { status: 202 })
          return Response.json({
            jsonrpc: "2.0",
            id,
            result: { jobs: [{ ...listing, title: role + i }] },
          })
        },
      )
      return dualSearch(client, role, text)
    })
    try {
      const overflow = await Promise.all(searches.slice(2))
      expect(opened).toBe(4)
      expect(
        overflow.every((entry) => entry.unavailable && !entry.jobs.length),
      ).toBeTrue()
    } finally {
      gate.resolve()
    }
    const admitted = await Promise.all(searches.slice(0, 2))
    expect(admitted.map((entry) => entry.jobs[0].title)).toEqual([
      role + 0,
      role + 1,
    ])
  },
  1000,
)

test("an explicit ID equal to the URL slug must not be misidentified as missing", async () => {
  const { jobs } = await dualSearch(
    async (method) => [{ ...listing, id: method === keyword ? "one" : "two" }],
    role,
    text,
  )
  expect(jobs.map(({ id }) => id)).toEqual(["one", "two"])
})

test("different original URLs without an explicit ID stay separate", async () => {
  const { jobs } = await dualSearch(
    async (method) => [
      {
        title: "AI Engineer",
        url:
          "https://alumnx.com/jobs/shared?req=" +
          (method === keyword ? "120" : "125"),
      },
    ],
    "AI Engineer",
    "Python",
  )
  expect(new Set(jobs.map((job) => job.id)).size).toBe(2)
})
