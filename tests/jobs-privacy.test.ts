import { expect, mock, test } from "bun:test"
import { createJobsClient } from "@/server/jobs/mcp"
import { roleQuery } from "@/server/jobs/query"
import { searchJobs } from "@/server/jobs/search"
import { shortlist } from "@/server/jobs/shortlist"

const profile = {
  revision: 1,
  skills: [{ value: "Python", excerpt: "Python", start: 0, end: 6 }],
  qualifications: [],
  experience: [],
  experienceMonths: null,
}

test.each([
  "+1 555 123 4567",
  "+44 123 456 7890",
  "(555) 123-4567",
  "555.123.4567",
  "555/123/4567",
  "github.com/jane",
  "Jane.Example.dev",
  "example.org",
  "profile.co.in/abc",
  "contact@example.org",
  "github。com/jane",
  "Node.js/jane",
])("contact-like query is blocked before keyword or résumé dispatch, even on refresh: %s", async (contact) => {
  const client = mock(async () => ({ jobs: [] }))
  const keyword = "Python " + contact
  const prior = { keyword, city: null, mode: null }
  const until = Date.now() + 5000
  for (const text of ["Find Python jobs " + contact, "Refresh results"]) {
    expect((await searchJobs(client, text, until, prior)).clarification).toBeTruthy()
    expect((await shortlist(client, text, until, prior, profile)).clarification).toBeTruthy()
  }
  expect(client).not.toHaveBeenCalled()
  const transport = mock(async () => Response.json({}))
  const mcp = createJobsClient("https://example.invalid", transport)
  await expect(mcp("search_jobs_by_keyword", { keyword }, until)).rejects.toMatchObject({
    code: "denied",
  })
  expect(transport).not.toHaveBeenCalled()
})

test.each(["Node.js", "Next.js", ".NET", "ASP.NET", "Vue.js", "Python 3.12", "C++"])(
  "technology keywords remain searchable: %s",
  (name) => {
    expect(roleQuery("Find " + name + " jobs")?.keyword).toBe(name)
  },
)

test.each([
  "I am Avery Sample looking for Python jobs",
  "I’m nila example looking for Python jobs",
  "Avery Sample here find Python jobs",
  "Find Python jobs candidate ID AB1234",
  "Find Python jobs user ID XYZ123",
  "Find Python jobs applicant ID AB-123",
  "Find Python jobs DOB 1990",
  "Find Python jobs 123 Sample Road",
])("personal disclosures block both searches and refresh before dispatch: %s", async (text) => {
  const { redact } = await import("@/server/agent")
  const until = Date.now() + 5000
  const client = mock(async () => ({ jobs: [] }))
  const prior = { keyword: text, city: null, mode: null }
  for (const question of [text, "Refresh results"]) {
    expect((await searchJobs(client, question, until, prior)).clarification).toBeTruthy()
    expect((await shortlist(client, question, until, prior, profile)).clarification).toBeTruthy()
  }
  expect(client).not.toHaveBeenCalled()
  expect(redact(text)).toBe("[private]")
  const transport = mock(async () => Response.json({}))
  const mcp = createJobsClient("https://example.invalid", transport)
  await expect(mcp("search_jobs_by_keyword", { keyword: text }, until)).rejects.toMatchObject({ code: "denied" })
  await expect(mcp("search_jobs_by_resume", { resumeText: "SQL, " + text }, until)).rejects.toMatchObject({ code: "denied" })
  expect(transport).not.toHaveBeenCalled()
})

test("ordinary first-person role queries stay searchable with pay kept local", () => {
  expect(roleQuery("I’m looking for Java Developer jobs")?.keyword).toBe("Java Developer")
  expect(roleQuery("I am a Python developer looking for jobs")?.keyword).toBe("Python developer")
  expect(roleQuery("I am looking for Node.js jobs paying at least 12 LPA")?.keyword).toBe("Node.js")
})
