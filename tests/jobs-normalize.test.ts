import { expect, test } from "bun:test"
import { normalizeJobs } from "@/server/jobs/normalize"

const keyword = "search_jobs_by_keyword"
const resume = "search_jobs_by_resume"
const retrievedAt = "2026-12-29T10:00:00.000Z"
const { observedResponses } = await Bun.file(
  "specs/implementation-plan/alumnx-career-copilot/two-cities.json",
).json()
const parse = (raw: unknown) => normalizeJobs(raw, keyword, retrievedAt)

test("saved portal keyword text preserves order, unknown fields and provenance", () => {
  const text = observedResponses.find(
    (row: { method: string }) => row.method === keyword,
  ).text
  const { jobs, rejected } = parse({ content: [{ type: "text", text }] })
  expect(rejected).toBe(0)
  expect(jobs.map((job) => job.id)).toEqual([
    "0beb6caa",
    "c84766ba",
    "6767d016",
    "6d47c2c5",
    "db5d083d",
  ])
  expect(jobs[1]).toEqual({
    id: "c84766ba",
    title: "AI Engineer",
    company: null,
    location: "India",
    mode: "remote",
    experience: "2+ yrs",
    skills: null,
    url: "https://alumnx.com/jobs/c84766ba",
    method: keyword,
    retrievedAt,
  })
})

test("saved résumé response is parsed offline with company, exact location and skills", () => {
  const text = observedResponses.find(
    (row: { method: string }) => row.method === resume,
  ).text
  const { jobs } = normalizeJobs(text, resume, retrievedAt)
  expect(jobs).toHaveLength(5)
  expect(jobs[0]).toMatchObject({
    title: "AI Automation Engineer",
    company: "DataBeat",
    location: "Hyderabad, India | India",
    mode: null,
    skills: ["Python", "SQL", "LangChain", "FastAPI", "LangGraph"],
    method: resume,
  })
})

const listing = {
  id: "stable-id",
  title: "Backend engineer",
  company: "Alumnx test",
  url: "https://alumnx.com/jobs/1234?from=jobs&source=a%2Bb#apply",
  skills: ["Python", "C++"],
}

test("structured responses preserve the supplied exact link and only public listing fields", () => {
  const rows = [{ ...listing, internalNotes: "private" }]
  const result = parse({
    structuredContent: { jobs: rows },
    content: [{ type: "text", text: "Summary" }],
  })
  expect(result).toEqual({
    jobs: [
      {
        ...listing,
        method: keyword,
        retrievedAt,
        location: null,
        mode: null,
        experience: null,
      },
    ],
    rejected: 0,
  })
  expect(
    parse({
      content: [{ type: "text", text: JSON.stringify({ jobs: rows }) }],
    }),
  ).toEqual(result)
})

test("explicit no-hit replies stay distinct from malformed or failed responses", () => {
  for (const empty of [
    { structuredContent: { jobs: [] } },
    {
      content: [
        {
          type: "text",
          text: 'No active jobs found matching "Fortran cryogenic botanist".',
        },
      ],
    },
    [],
  ])
    expect(parse(empty)).toEqual({ jobs: [], rejected: 0 })
  for (const invalid of [
    null,
    {},
    "Service unavailable",
    "",
    "{broken",
    { content: [] },
    { isError: true, content: [{ type: "text", text: "No jobs found." }] },
    {
      content: [
        { type: "image", text: 'No active jobs found matching "example".' },
      ],
    },
    { isError: true, structuredContent: { jobs: [listing] } },
    [{ id: "no-link", title: "No URL" }],
  ])
    expect(() => parse(invalid)).toThrow("Malformed job results")
})

test("reject fabricated, non-portal or incomplete entries without losing a usable original", () => {
  const invalid = [
    "https://alumnx.com.invalid.test/jobs/abc",
    "https://alumnx.com@other.test/jobs/abc",
    "https://user@alumnx.com/jobs/abc",
    "http://alumnx.com/jobs/abc",
    "https://alumnx.com/jobs/../admin",
    "https://alumnx.com/jobs/%2fnew",
    "https://alumnx.com/jobs/abc\n",
    "https://alumnx.com:8080/jobs/abc",
    "https://alumnx.com/jobs/",
    "https://alumnx.com/other",
    "https://alumnx.com/jobs/x?abc\u0000foo",
    "javascript:alert(1)",
    null,
  ]
  const { jobs, rejected } = parse([
    ...invalid.map((url) => ({ ...listing, url })),
    { ...listing, title: 25 },
    listing,
  ])
  expect(jobs).toHaveLength(1)
  expect(jobs[0].url).toBe(listing.url)
  expect(rejected).toBe(invalid.length + 1)
})

test("duplicates merge by ID, retain first position and URL, and conflicting fields stay unknown", () => {
  const other = { ...listing, id: "other", url: "https://alumnx.com/jobs/456" }
  const { jobs, rejected } = parse([
    { ...listing, mode: "remote" },
    other,
    {
      ...listing,
      url: listing.url + "&return=true",
      mode: "office",
      experience: "1 year",
    },
    { ...listing, mode: "remote" },
    other,
  ])
  expect(jobs.map((j) => j.id)).toEqual(["stable-id", "other"])
  expect(rejected).toBe(0)
  expect(jobs[0]).toMatchObject({
    url: listing.url,
    mode: null,
    experience: "1 year",
  })
})

test("provider strings cannot echo service URLs, control characters or oversized text into chat history", () => {
  const service = "https://example.invalid/not-a-listing"
  const result = parse({
    jobs: [
      {
        ...listing,
        id: service,
        location: service,
        mode: "hybrid\u0000",
        experience: "x".repeat(4096),
        skills: ["FastAPI", service],
      },
      { ...listing, title: service },
    ],
  })
  expect(result.rejected).toBe(1)
  expect(result.jobs[0]).toMatchObject({
    id: "1234",
    mode: null,
    location: null,
    experience: null,
    skills: ["FastAPI"],
  })
  expect(JSON.stringify(result)).not.toContain(service)
})

test("one ID pointing at two portal paths cannot select a reliable original link", () => {
  expect(() =>
    parse([listing, { ...listing, url: "https://alumnx.com/jobs/another" }]),
  ).toThrow("Malformed job results")
})

test("a mandatory tag inside a skill list stays mandatory alongside explicit requirements", () => {
  const { jobs } = parse([
    {
      ...listing,
      skills:
        "Python, Kubernetes (required), CI/CD [must-have], Docker (optional)",
      requiredSkills: ["SQL"],
    },
    {
      ...listing,
      id: "other",
      url: "https://alumnx.com/jobs/other",
      skills: ["Rust (mandatory)", "Java (not required)"],
    },
  ])
  expect(jobs[0].requiredSkills).toEqual(["SQL", "Kubernetes", "CI/CD"])
  expect(jobs[0].skills).toEqual(["Python", "Docker (optional)"])
  expect(jobs[1].requiredSkills).toEqual(["Rust"])
  expect(jobs[1].skills).toEqual(["Java (not required)"])
})
