import { expect, test } from "bun:test"
import {
  createGateway,
  developmentPrice,
  type Adapter,
  type Attempt,
} from "@/server/model"

const usage = { inputTokens: 1400, outputTokens: 210 }
const fixture = (generate: Adapter["generate"], options = {}) => {
  const ledger = new Map<string, Attempt>()
  const gateway = createGateway(
    {
      model: "fixture",
      source: "simulated",
      price: developmentPrice,
      generate,
    },
    options,
  )
  const turn = (ms = 12000) =>
    gateway({
      turnId: crypto.randomUUID(),
      deadline: Date.now() + ms,
      record: async (attempt) => {
        ledger.set(attempt.id, attempt)
      },
    })
  return { ledger, turn }
}

test("attempt is reserved before dispatch and reconciled once at fictional rates", async () => {
  const { ledger, turn } = fixture(async ({ attemptId }) => {
    expect(ledger.get(attemptId)?.result).toBe("pending")
    return { value: "program", usage: { ...usage, totalTokens: 1610 } }
  })
  expect(await turn()("intake", "Is there a course?")).toBe("program")
  expect([...ledger.values()]).toMatchObject([
    {
      ...usage,
      model: "fixture",
      stage: "intake",
      attempt: 1,
      source: "simulated",
      currency: "USD",
      priceVersion: "fictional-v1",
      cost: 0.00224,
      result: "success",
    },
  ])
})

test("one paid safe retry across stages, three total foreground calls, sentiment separate", async () => {
  let calls = 0
  const { turn, ledger } = fixture(async () =>
    ++calls === 2
      ? { value: "ok", usage }
      : { failure: "safe-transient", usage },
  )
  const run = turn()
  expect(await run("intake", "General advice")).toBe("ok")
  await expect(run("answering", "Skills")).rejects.toThrow()
  await expect(run("extraction", "CV")).rejects.toThrow()
  expect(calls).toBe(3)
  expect([...ledger.values()].map((row) => row.cost)).toEqual([
    0.00224, 0.00224, 0.00224,
  ])
  await expect(run("sentiment", "Thanks")).rejects.toThrow()
  await expect(run("sentiment", "Thanks")).rejects.toThrow()
  expect(calls).toBe(4)
})

test("ambiguous paid failures and lost responses never retry", async () => {
  const { turn, ledger } = fixture(async ({ stage }) => {
    if (stage === "intake") throw Error("lost response")
    return { failure: "ambiguous", usage }
  })
  await expect(turn()("intake", "General advice")).rejects.toThrow()
  await expect(turn()("answering", "Relevant skills")).rejects.toThrow()
  expect([...ledger.values()]).toMatchObject([
    { result: "failed", cost: null },
    { result: "failed", cost: 0.00224 },
  ])
})

test("expired deadlines, excess context and retry guidance stop dispatch", async () => {
  let calls = 0
  const { turn, ledger } = fixture(async () => {
    calls++
    return { failure: "safe-transient", retryAfterMs: 10000 }
  })
  await expect(turn(-1)("intake", "General advice")).rejects.toThrow()
  await expect(turn()("sentiment", "x".repeat(32000))).rejects.toThrow()
  await expect(turn(200)("answering", "Skills")).rejects.toThrow()
  await expect(turn()("sentiment", "Thanks")).rejects.toThrow()
  expect(calls).toBe(1)
  expect(ledger.size).toBe(1)
})

test("abort at deadline but retain slot until provider actually stops", async () => {
  let aborted = false
  const hold = Promise.withResolvers<{ value: string }>()
  const { turn, ledger } = fixture(async ({ signal }) => {
    signal.addEventListener("abort", () => {
      aborted = true
    })
    return hold.promise
  })
  const first = turn(40)("intake", "Advice")
  const busy = Array.from({ length: 5 }, () =>
    turn()("answering", "Competencies"),
  )
  await expect(first).rejects.toThrow()
  expect(aborted).toBeTrue()
  await expect(turn()("intake", "New advice")).rejects.toThrow()
  expect(ledger.size).toBe(6)
  hold.resolve({ value: "ok" })
  await Promise.all(busy)
  expect(await turn()("intake", "New advice")).toBe("ok")
}, 500)

test.each([
  { requestsPerMinute: 1 },
  { requestsPerDay: 1 },
  { tokensPerMinute: 2000 },
  { spendPerDay: 0.004 },
])("shared quota blocks a second owner before dispatch %j", async (limits) => {
  const { turn, ledger } = fixture(async () => ({ value: "ok", usage }), limits)
  await turn()("intake", "General advice")
  await expect(turn()("intake", "General advice")).rejects.toThrow()
  expect(ledger.size).toBe(1)
})

test("background work has a single slot and yields to foreground", async () => {
  const hold = Promise.withResolvers<{ value: string }>()
  const { turn } = fixture(async () => hold.promise)
  const first = turn()("sentiment", "Thanks")
  await expect(turn()("sentiment", "Great")).rejects.toThrow()
  const other = turn()("intake", "Roles in Delhi")
  hold.resolve({ value: "ok" })
  await Promise.all([first, other])
})

test("itemized billing categories counted once and unpriced or malformed usage remains unknown", async () => {
  const rows: Attempt[] = []
  const gateway = createGateway({
    model: "example",
    source: "measured",
    price: { ...developmentPrice, categories: { thinking: 2 } },
    generate: async ({ context }) => ({
      value: "ok",
      usage:
        context === "invalid"
          ? { ...usage, inputTokens: -1 }
          : { ...usage, categories: { [context]: 100 } },
    }),
  })
  for (const context of ["thinking", "unpriced", "invalid"]) {
    await gateway({
      turnId: crypto.randomUUID(),
      deadline: Date.now() + 5000,
      record: async (attempt) => {
        if (attempt.result !== "pending") rows.push(attempt)
      },
    })("answering", context)
  }
  expect(rows.map((row) => row.cost)).toEqual([0.00244, null, null])
  expect(rows[0].categories).toEqual({ thinking: 100 })
})

test("invalid rates cannot bypass the shared spend limit", () => {
  for (const input of [-1, NaN, Infinity]) {
    expect(() =>
      createGateway({
        model: "fixture",
        source: "simulated",
        price: { ...developmentPrice, input },
        generate: async () => ({ usage }),
      }),
    ).toThrow()
  }
})

test("background sentiment leaves the last request available for the user", async () => {
  const {turn,ledger}=fixture(async()=>({value:"ok",usage}),{requestsPerMinute:2})
  await turn()("sentiment","Thanks")
  await expect(turn()("sentiment","Thanks")).rejects.toThrow("Model budget exhausted")
  expect(await turn()("intake","Which course?")).toBe("ok")
  expect(ledger.size).toBe(2)
})

test("cached prompt tokens count once across replay, stages and conversation receipts", async () => {
  const { summarizeUsage } = await import("@/features/usage/summary")
  const attempts: Attempt[] = []
  const gateway = createGateway({
    model: "fixture",
    source: "measured",
    price: { ...developmentPrice, categories: { cached: 0.25 } },
    generate: async () => ({
      value: "ok",
      usage: { inputTokens: 1200, outputTokens: 210, categories: { cached: 200 } },
    }),
  })
  const invoke = gateway({
    turnId: crypto.randomUUID(),
    deadline: Date.now() + 5000,
    record: async (row) => {
      if (row.result !== "pending") attempts.push(row)
    },
  })
  await invoke("intake", "Course details")
  await invoke("answering", "Week 2")
  const [group] = summarizeUsage([...attempts, attempts[0]])
  expect(group.tokens).toBe("2,800 input · 420 output tokens")
  expect(group.total).toBe("USD $0.00418")
  expect(group.stages[0].tokens).toBe("1,400 input · 210 output tokens")
  expect(group.attempts[1].total).toBe("USD $0.00209")
})
