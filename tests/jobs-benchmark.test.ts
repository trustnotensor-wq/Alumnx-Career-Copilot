import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { normalizeJobs, type Job } from "@/server/jobs/normalize"
import { roleQuery } from "@/server/jobs/query"
import { rankJobs } from "@/server/jobs/rank"
import { shortlist } from "@/server/jobs/shortlist"
import { extractResume } from "@/server/profile/extract"

type Verdict = "relevant" | "conflict" | "unknown"
type Response = { jobs: { id: string; url: string }[] }
type Sample = {
  split: "development" | "heldOut"
  name: string
  resume: string
  keyword: Response
  byResume: Response
  cases: { query: string; verdicts: Record<string, Verdict> }[]
}
const source = await Bun.file("tests/fixtures/jobs-eval.json").text()
const data: Sample[] = JSON.parse(source)
const digest = createHash("sha256").update(source).digest("hex")
test("both simulated responses and pre-ranking labels stay frozen across reruns", () => {
  expect(digest).toBe(
    "1e56fecaa8edac3bf235a2d934a16e7216e025760801ebb5401c872c2b7a17ea",
  )
  for (const split of ["development", "heldOut"])
    expect(data.filter((row) => row.split === split)).toHaveLength(3)
  for (const { byResume, keyword, cases } of data) {
    expect(cases).toHaveLength(2)
    const ids = new Set([...byResume.jobs, ...keyword.jobs].map(({ id }) => id))
    for (const { verdicts } of cases)
      expect(new Set(Object.keys(verdicts))).toEqual(ids)
  }
})

const score = (
  shown: Job[],
  originals: Response["jobs"],
  verdicts: Record<string, Verdict>,
) => {
  const count = (label: Verdict) =>
    shown.filter(({ id }) => verdicts[id] === label).length
  const hits = count("relevant")
  const conflicts = count("conflict")
  const unknowns = count("unknown")
  const exact = shown.filter((job) =>
    originals.some(({ id, url }) => id === job.id && url === job.url),
  ).length
  const missed = Object.keys(verdicts).filter(
    (id) => verdicts[id] === "relevant" && !shown.some((job) => job.id === id),
  )
  return { shown: shown.length, hits, conflicts, unknowns, missed, exact }
}

for (const sample of data) {
  const { split, name, resume, byResume, keyword, cases } = sample
  const profile = { ...extractResume(resume), revision: 1 }
  const raw = normalizeJobs(
    byResume,
    "search_jobs_by_resume",
    "2026-12-29",
  ).jobs
  for (const { query, verdicts } of cases) {
    test(`simulated ${split} · ${name} · ${query}`, async () => {
      const filters = roleQuery(query)
      if (!filters) throw Error("Cannot parse " + query)
      const calls: string[] = []
      const expanded = await shortlist(
        async (method) => {
          calls.push(method)
          return method === "search_jobs_by_keyword" ? keyword : byResume
        },
        query,
        Date.now() + 5000,
        null,
        profile,
      )
      expect(calls.sort()).toEqual([
        "search_jobs_by_keyword",
        "search_jobs_by_resume",
      ])
      expect(expanded.snapshot?.coverage).toBe(
        "Searched by keyword and résumé.",
      )
      const combined = [...byResume.jobs, ...keyword.jobs]
      const reranked = rankJobs(raw, profile, filters).fits.slice(0, 3)
      const A = score(raw.slice(0, 3), byResume.jobs, verdicts)
      const B = score(reranked, byResume.jobs, verdicts)
      const C = score(expanded.jobs, combined, verdicts)
      if (process.env.JOBS_EVAL_REPORT === "1")
        console.log(JSON.stringify({ split, name, query, A, B, C }))
      expect(new Set(expanded.cards).size).toBe(expanded.jobs.length)
      for (const run of [A, B, C]) {
        expect(run.shown).toBeLessThanOrEqual(3)
        expect(run.hits + run.conflicts + run.unknowns).toBe(run.shown)
        expect(run.exact).toBe(run.shown)
      }
      for (const [run, pool] of [
        [B, byResume.jobs],
        [C, combined],
      ] as const) {
        expect(run.conflicts).toBe(0)
        expect(run.unknowns).toBe(0)
        expect(run.hits > 0).toBe(
          pool.some(({ id }) => verdicts[id] === "relevant"),
        )
      }
    })
  }
}
