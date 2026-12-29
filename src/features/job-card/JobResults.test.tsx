import { expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"
import { QueryClientProvider } from "@tanstack/react-query"
import { History } from "@/features/chat/History"
import { createClient } from "@/features/chat/use-chat"
import { JobResults } from "@/features/job-card/JobResults"
import { searchJobs } from "@/server/jobs/search"
import { shortlist } from "@/server/jobs/shortlist"
import { extractResume } from "@/server/profile/extract"

const listing = (id: string, salary?: string) => ({
  id,
  url: "https://alumnx.com/jobs/" + id,
  title: "Data Analyst",
  salary,
  experience: "1+ years",
  mode: "remote",
  skills: ["SQL"],
  location: "Pune",
})

test("saved keyword results show the exact portal pay alongside the original listing", async () => {
  const salary = "₹12,50,000 – ₹15,00,000 per annum"
  const result = await searchJobs(
    async () => [listing("alpha", salary), listing("beta")],
    "Find Data Analyst jobs",
    Date.now() + 5000,
  )
  const turn = {
    ...result,
    id: "turn",
    requestId: "request",
    text: "Find Data Analyst jobs",
    createdAt: "2026-12-30T00:00:00Z",
    status: "completed" as const,
  }
  const html = renderToStaticMarkup(
    <QueryClientProvider client={createClient()}>
      <History threadId="thread" turns={[turn]} />
    </QueryClientProvider>,
  )
  expect(html).toContain("Salary · " + salary)
  expect(html.match(/Salary · /g)).toHaveLength(1)
  expect(html).toContain('href="https://alumnx.com/jobs/alpha"')
})

test("keyword duplicates with different pay require confirmation", async () => {
  const result = await searchJobs(
    async () => [listing("alpha", "10 LPA"), listing("alpha", "15 LPA")],
    "Find Data Analyst jobs",
    Date.now() + 5000,
  )
  const html = renderToStaticMarkup(<JobResults jobs={result.jobs} />)
  expect(html).toContain("Needs confirmation · salary")
  expect(html).not.toMatch(/10 LPA|15 LPA/)
})

test("ranked cards surface pay without treating disputed figures as agreed facts", async () => {
  const result = await shortlist(
    async (method) => [
      listing(
        "alpha",
        method === "search_jobs_by_keyword" ? "10 LPA" : "15 LPA",
      ),
      listing("beta", "12.5 LPA"),
    ],
    "Find Data Analyst jobs",
    Date.now() + 5000,
    null,
    { ...extractResume("Skills: SQL\n3 years of experience"), revision: 1 },
  )
  const html = renderToStaticMarkup(<JobResults jobs={result.jobs} />)
  expect(html).toContain("Why it fits")
  expect(html).toContain("Salary · 12.5 LPA")
  expect(html).toContain("Needs confirmation · salary")
  expect(html).not.toMatch(/10 LPA|15 LPA/)
})
