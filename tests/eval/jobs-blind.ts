// bun tests/eval/jobs-blind.ts [--details] · local fixtures only, no network.
// All arms use the same union labels. Unknown includes unresolved requirements
// and contradictory sources. Pay is annual INR. If an advertised range crosses
// the requested minimum, confirmation is necessary. A known conflict dominates.
// Precision is over shown cards. Recall uses every relevant job in the union,
// even a fourth fit. A no-fit case is scored separately, outside mean nDCG.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { normalizeJobs, type Job } from "@/server/jobs/normalize"
import { resolveQuery } from "@/server/jobs/query"
import { rankJobs } from "@/server/jobs/rank"
import { shortlist } from "@/server/jobs/shortlist"
import { extractResume } from "@/server/profile/extract"

type Labels = {
  query: string
  best: string[]
  conflicts: string[]
  unknown: string[]
  irrelevant: string[]
  notes: string
}
type Entry = Pick<Job, "id" | "url">
type Profile = {
  name: string
  split: "development" | "heldOut"
  resume: string
  byResume: Entry[]
  keyword: Entry[]
  cases: Labels[]
}

const file = await Bun.file(new URL("jobs-blind.json", import.meta.url)).text()
const digest = createHash("sha256").update(file).digest("hex")
assert.equal(
  digest,
  "e117052feeafc3373eb6162c0ba80750f459fa0405b820ecd7e2c445007e28e0",
)
const samples: Profile[] = JSON.parse(file)

// Labels are in the intended order. Grades 3, 2 and 1 reward the first,
// second and remaining acceptable roles. Anything else earns zero gain.
const scoreJobs = (
  shown: Entry[],
  originals: Entry[],
  name: string,
  labels: Labels,
) => {
  assert.ok(shown.length <= 3)
  const ids = shown.map((job) => job.id.slice(name.length + 1))
  assert.equal(
    new Set(ids).size,
    shown.length,
    "duplicate displayed requisition",
  )
  const count = (group: string[]) =>
    ids.filter((id) => group.includes(id)).length
  const hits = count(labels.best)
  const conflicts = count(labels.conflicts)
  const unknown = count(labels.unknown)
  const irrelevant = count(labels.irrelevant)
  assert.equal(hits + conflicts + unknown + irrelevant, shown.length)
  const exact = shown.filter((job) =>
    originals.some((entry) => entry.id === job.id && entry.url === job.url),
  ).length
  const dcg = (order: string[]) =>
    order.slice(0, 3).reduce((sum, id, index) => {
      const rank = labels.best.indexOf(id)
      const grade = rank < 0 ? 0 : Math.max(1, 3 - rank)
      return sum + grade / Math.log2(index + 2)
    }, 0)
  const ideal = dcg(labels.best)
  return {
    ids,
    shown: ids.length,
    hits,
    conflicts,
    unknown,
    irrelevant,
    exact,
    missed: labels.best.filter((id) => !ids.includes(id)),
    ndcg: ideal ? dcg(ids) / ideal : null,
  }
}

const evaluate = async (sample: Profile, labels: Labels) => {
  const { name, byResume, keyword } = sample
  const { query, best, conflicts, unknown, irrelevant } = labels
  const all = [...byResume, ...keyword]
  const union = [...new Set(all.map((job) => job.id))].sort()
  assert.equal(union.length, 7)
  assert.deepEqual(
    [...best, ...conflicts, ...unknown, ...irrelevant]
      .map((id) => name + "-" + id)
      .sort(),
    union,
  )
  const profile = { ...extractResume(sample.resume), revision: 1 }
  const raw = normalizeJobs(
    byResume,
    "search_jobs_by_resume",
    "2026-12-30T00:00:00Z",
  ).jobs
  const filters = resolveQuery(query, null)
  const reranked = filters ? rankJobs(raw, profile, filters).fits : []
  const calls: string[] = []
  const combined = await shortlist(
    async (method) => {
      calls.push(method)
      if (method === "search_jobs_by_resume") return { jobs: byResume }
      assert.equal(method, "search_jobs_by_keyword")
      return { jobs: keyword }
    },
    query,
    Date.now() + 5000,
    null,
    profile,
  )
  if (!combined.clarification) {
    assert.deepEqual(calls.sort(), [
      "search_jobs_by_keyword",
      "search_jobs_by_resume",
    ])
    assert.ok(combined.snapshot, "fixture response not usable")
    assert.deepEqual(
      combined.cards,
      combined.jobs.map((job) => job.id),
    )
  }
  const A = scoreJobs(byResume.slice(0, 3), byResume, name, labels)
  const B = scoreJobs(reranked.slice(0, 3), byResume, name, labels)
  const C = scoreJobs(combined.jobs, all, name, labels)
  return {
    split: sample.split,
    name,
    query,
    ideal: best,
    clarified: !!combined.clarification,
    A,
    B,
    C,
    deltaHits: { BminusA: B.hits - A.hits, CminusB: C.hits - B.hits },
  }
}

type Row = Awaited<ReturnType<typeof evaluate>>
const summarize = (rows: Row[], arm: "A" | "B" | "C") => {
  const positive = rows.filter((row) => row.ideal.length)
  const negative = rows.filter((row) => !row.ideal.length)
  const sum = (
    field: "shown" | "hits" | "conflicts" | "unknown" | "irrelevant" | "exact",
  ) => rows.reduce((total, row) => total + row[arm][field], 0)
  const shown = sum("shown"),
    hits = sum("hits")
  const relevant = rows.reduce((total, row) => total + row.ideal.length, 0)
  return {
    arm,
    cases: rows.length,
    positive: positive.length,
    covered: positive.filter((row) => row[arm].hits > 0).length,
    negative: negative.length,
    abstained: negative.filter((row) => row[arm].shown === 0).length,
    shown,
    hits,
    relevant,
    missed: relevant - hits,
    conflicts: sum("conflicts"),
    unknown: sum("unknown"),
    irrelevant: sum("irrelevant"),
    exact: sum("exact"),
    precision: shown ? hits / shown : null,
    recall: relevant ? hits / relevant : null,
    ndcgAt3: positive.length
      ? positive.reduce((total, row) => total + row[arm].ndcg!, 0) /
        positive.length
      : null,
  }
}

const rows: Row[] = []
for (const sample of samples)
  for (const labels of sample.cases) rows.push(await evaluate(sample, labels))
const breakdown = (cases: Row[]) =>
  (["A", "B", "C"] as const).map((arm) => summarize(cases, arm))
console.log(
  JSON.stringify(
    {
      digest,
      all: breakdown(rows),
      development: breakdown(rows.filter((row) => row.split === "development")),
      heldOut: breakdown(rows.filter((row) => row.split === "heldOut")),
      clarifications: rows
        .filter((row) => row.clarified)
        .map((row) => row.query),
      rows: process.argv.includes("--details") ? rows : undefined,
    },
    null,
    2,
  ),
)
