import { expect, test, mock } from "bun:test"
import { salaryCheck, salaryFloor } from "@/server/jobs/salary"
import { resolveQuery, roleQuery } from "@/server/jobs/query"
import { searchJobs } from "@/server/jobs/search"
import { readListings, reconcileJobs } from "@/server/jobs/normalize"
import { shortlist } from "@/server/jobs/shortlist"
import { extractResume } from "@/server/profile/extract"
import {
  changeQuery,
  preferenceCommand,
} from "@/server/jobs/preference-command"

test("a floor requires an explicit INR annual amount", () => {
  for (const value of [
    "12.5 LPA",
    "₹12.50 lakh per year",
    "INR 1250000 annually",
    "₹12,50,000/year",
    "₹1,250,000 p.a.",
  ])
    expect(salaryFloor(value)).toBe(1250000)
  for (const value of [
    "12",
    "0 LPA",
    "₹10 lakh",
    "12-15 LPA",
    "12 LPA + bonus",
    "USD 15 LPA",
    "INR 50,000 per month",
    "₹1,23,1234/year",
  ])
    expect(salaryFloor(value)).toBeNull()
})

test("only guaranteed bounds can pass or conflict with a floor", () => {
  for (const [salary, expected] of [
    ["12-15 LPA", true],
    ["12 LPA", true],
    ["12.5+ LPA", true],
    ["₹12,00,000 – ₹15,00,000 per annum", true],
    ["8 LPA to 11 LPA", false],
    ["up to 11 LPA", false],
    ["INR 1100000/year", false],
    ["8-12 LPA", null],
    ["10+ LPA", null],
    ["up to 18 LPA", null],
    ["14–9 LPA", null],
    ["15 LPA + equity", null],
    ["100000/month", null],
    [null, null],
  ] as const)
    expect(salaryCheck(salary, 1200000)).toBe(expected)
})

test("keep salary local, including follow-ups, and reject ambiguous conditions", async () => {
  const first = roleQuery(
    "Find remote Backend Developer jobs in Pune or Mumbai paying at least ₹12,00,000/year",
  )
  expect(first).toEqual({
    keyword: "Backend Developer",
    mode: "remote",
    city: "Pune or Mumbai",
    salary: 1200000,
  })
  expect(resolveQuery("Find QA jobs", first)).toEqual({
    ...first!,
    keyword: "QA",
  })
  expect(
    roleQuery("Find remote QA roles with a minimum salary of 9 LPA")?.salary,
  ).toBe(900000)
  const call = mock(async () => [])
  for (const clause of [
    "above 10 LPA",
    "10 LPA",
    "paying 10k",
    "at least 20",
    "with a salary of $5k",
    "paying at least 8-12 LPA",
    "paying at least 10 LPA or 9 LPA",
    "for 10LPA",
    "paying at least 10 LPA per month",
  ]) {
    const result = await searchJobs(
      call,
      "Find QA jobs " + clause,
      Date.now() + 5000,
    )
    expect(result.clarification).toBeTruthy()
  }
  expect(call).not.toHaveBeenCalled()
})

const listing = (id: string, salary?: string) => ({
  id,
  salary,
  title: "Data Analyst",
  skills: ["SQL"],
  experience: "2+ years",
  location: "Mumbai",
  mode: "remote",
  url: "https://alumnx.com/jobs/" + id,
})
test("retain original salary fields from both sources, never resolve contradictory copies", () => {
  const keyword = readListings(
    "1. **Data Analyst**\nSalary: 8-10 LPA | Mode: remote\nApply: https://alumnx.com/jobs/abc",
    "search_jobs_by_keyword",
    "today",
  )
  const resume = readListings(
    [listing("abc", "20 LPA")],
    "search_jobs_by_resume",
    "today",
  )
  const [job] = reconcileJobs([...keyword.listings, ...resume.listings]).jobs
  expect(job.sources?.map((j) => j.salary)).toEqual(["8-10 LPA", "20 LPA"])
  expect(job.salary).toBeNull()
  expect(job.disputed).toContain("salary")
})

const request = "Find remote Data Analyst jobs in Mumbai paying at least 12 LPA"
const pool = [
  listing("aaa", "10-14 LPA"),
  listing("bbb", "10 LPA"),
  listing("ccc", "12 LPA"),
  listing("ddd"),
  listing("eee", "16 LPA"),
]
test("keyword search groups unresolved pay separately and sends only the role", async () => {
  const call = mock(async () => pool)
  const deadline = Date.now() + 5000
  const result = await searchJobs(call, request, deadline)
  expect(call).toHaveBeenCalledWith(
    "search_jobs_by_keyword",
    { keyword: "Data Analyst", topN: 5 },
    deadline,
  )
  expect(result.cards).toEqual(["ccc", "eee", "aaa", "ddd"])
  expect(result.jobs[2].unconfirmed).toEqual(["at least ₹12,00,000/year"])
  expect(result.reply).toContain("₹12,00,000/year")
})

test("salary conflict, unknown, overlap and dispute each stay out of recommendations", async () => {
  const calls: unknown[] = []
  const result = await shortlist(
    async (method, args) => {
      calls.push(args)
      return method === "search_jobs_by_keyword"
        ? pool
        : [listing("eee", "8 LPA")]
    },
    request,
    Date.now() + 5000,
    null,
    { ...extractResume("Skills: SQL\n3 years of experience"), revision: 1 },
  )
  expect(calls.length).toBe(2)
  expect(JSON.stringify(calls)).not.toMatch(/12|LPA|Mumbai|remote/)
  expect(result.cards).toEqual(["ccc"])
  expect(result.jobs[0].checks).toContain(
    "Pass · Salary · 12 LPA · requested at least ₹12,00,000/year",
  )
  expect(result.snapshot?.excluded.map((j) => j.id)).toEqual(["bbb"])
  expect(result.snapshot?.uncertain.map((j) => j.id).sort()).toEqual([
    "aaa",
    "ddd",
    "eee",
  ])
  expect(
    result.snapshot?.uncertain.find((j) => j.id === "eee")?.concerns.join(" "),
  ).toContain("disagree")
  expect(result.reply).toContain("₹12,00,000/year")
})

const saved = { keyword: "QA", city: "Pune", mode: null, salary: 1200000 }
test("standalone salary commands are local, tentative questions only preview", () => {
  for (const text of [
    "What if I lower the salary floor to 10 LPA?",
    "Preview minimum salary of ₹10,00,000/year",
    "Set minimum salary to 10 LPA?",
  ]) {
    const command = preferenceCommand(text)
    expect(command).toMatchObject({
      kind: "edit",
      field: "salary",
      preview: true,
    })
    if (command?.kind === "edit")
      expect(changeQuery(saved, command)).toEqual({ ...saved, salary: 1000000 })
  }
  for (const text of [
    "Set salary floor to 12",
    "Minimum salary 12-15 LPA",
    "Remove salary and mode",
    "Set salary floor to 10 LPA in Mumbai",
  ])
    expect(preferenceCommand(text)).toEqual({ kind: "clarify" })
  expect(preferenceCommand("Undo salary change")).toEqual({
    kind: "undo",
    field: "salary",
  })
  expect(preferenceCommand("Remove the salary filter")).toMatchObject({
    kind: "edit",
    field: "salary",
    action: "clear",
    preview: false,
  })
  expect(preferenceCommand(request)).toBeNull()
})

test("never send an ambiguous, qualified or unitless pay request", async () => {
  const client = mock(async () => [])
  for (const condition of [
    "base pay at least 12 LPA",
    "with CTC of 12L",
    "pay 12L",
    "pay 10",
    "minimum take home of 12 LPA",
    "with fixed pay of at least 15 LPA",
    "12 lpa preferred",
    "paid 13L",
    "12 l.p.a.",
  ]) {
    await searchJobs(client, "Find QA jobs " + condition, Date.now() + 1000)
  }
  expect(client).not.toHaveBeenCalled()
})

test("two contradictory salary lines in one source cannot override each other", () => {
  const result = readListings(
    "1. **Data Analyst**\nSalary: 8 LPA | Salary: 15 LPA\nApply: https://alumnx.com/jobs/abc",
    "search_jobs_by_keyword",
    "today",
  )
  expect(result.listings[0].salary).toBeNull()
})
