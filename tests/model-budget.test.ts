import { afterAll, afterEach, beforeEach, expect, test } from "bun:test"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import {
  createGateway,
  developmentPrice,
  type Adapter,
  type Attempt,
} from "@/server/model"
import type { Budget } from "@/server/model/budget"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a dedicated TEST_DATABASE_URL ending in _test")
const schema = "quota_" + crypto.randomUUID().replaceAll("-", "")
const connect = () =>
  new Pool({ connectionString, options: "-c search_path=" + schema, max: 4 })
const db = connect()
const replica = connect()
beforeEach(async () => {
  await db.query("CREATE SCHEMA " + schema)
  await migrate(db)
})
afterEach(async () => {
  await db.query("DROP SCHEMA " + schema + " CASCADE")
})
afterAll(async () => {
  await replica.end()
  await db.end()
})

const usage = { inputTokens: 1400, outputTokens: 210 }
const measured = (generate: Adapter["generate"]): Adapter => ({
  model: "fixture",
  source: "measured",
  price: developmentPrice,
  generate,
})
const turn = (
  pool: Pool,
  adapter: Adapter,
  options: Budget,
  attempts = new Map<string, Attempt>(),
) =>
  createGateway(
    adapter,
    options,
    pool,
  )({
    turnId: crypto.randomUUID(),
    deadline: Date.now() + 5000,
    record: async (row) => {
      attempts.set(row.id, row)
    },
  })

test("rolling spend survives new gateway instances and uses settled prices", async () => {
  let calls = 0
  const adapter = measured(async () => {
    calls++
    return { value: "ok", usage }
  })
  const budget = { spendPerDay: 0.006 }
  expect(await turn(db, adapter, budget)("intake", "Learn Python")).toBe("ok")
  expect(await turn(replica, adapter, budget)("intake", "Learn Python")).toBe(
    "ok",
  )
  await expect(
    turn(db, adapter, budget)("intake", "Learn Python"),
  ).rejects.toThrow("Model budget exhausted")
  expect(calls).toBe(2)
})

test.each([
  { requestsPerMinute: 1 },
  { tokensPerMinute: 2500 },
  { requestsPerDay: 1 },
  { spendPerDay: 0.005 },
])("racing gateways cannot overbook a shared limit %j", async (budget) => {
  let calls = 0
  const adapter = measured(async () => {
    calls++
    return { value: "ok", usage }
  })
  const results = await Promise.allSettled(
    [db, replica].map((pool) =>
      turn(pool, adapter, budget)("intake", "Intro to AI"),
    ),
  )
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
  expect(calls).toBe(1)
})

test("six dispatch slots and one background slot are shared across instances without holding connections", async () => {
  const gate = Promise.withResolvers<void>()
  let opened = 0
  const adapter = measured(async () => {
    opened++
    await gate.promise
    return { value: "ok", usage }
  })
  const run = (background = false) =>
    turn(
      opened % 2 ? replica : db,
      adapter,
      {},
    )(background ? "sentiment" : "intake", "Which lesson?")
  const start = async (background = false) => {
    const before = opened
    const pending = run(background)
    for (let n = 0; opened === before && n < 100; n++) await Bun.sleep(2)
    expect(opened).toBe(before + 1)
    return { pending }
  }
  const calls: Promise<unknown>[] = []
  try {
    calls.push((await start(true)).pending)
    const fast = async (work: Promise<unknown>) =>
      Promise.race([work, Bun.sleep(200).then(() => "blocked")])
    await expect(fast(run(true))).rejects.toThrow()
    for (let i = 0; i < 5; i++) calls.push((await start()).pending)
    await expect(fast(run())).rejects.toThrow()
    expect(opened).toBe(6)
  } finally {
    gate.resolve()
    await Promise.all(calls)
  }
  expect(await run(true)).toBe("ok")
})

test("migration carries recent measured costs once without tying quota to saved chat", async () => {
  // Restore the schema as it existed before durable budgeting.
  await db.query("DROP TABLE gemini_reservations, gemini_totals")
  const {
    rows: [{ id }],
  } = await db.query(`
    WITH guest AS (
      INSERT INTO guest_sessions(token_hash,expires_at) VALUES(gen_random_uuid()::text, now()+interval '1 day') RETURNING id
    ), room AS (
      INSERT INTO threads(owner_id) SELECT id FROM guest RETURNING id
    )
    INSERT INTO turns(thread_id,request_id,text,base_version,deadline)
    SELECT id,gen_random_uuid(),'Which curriculum?',0,now()+interval '10 seconds' FROM room RETURNING id`)
  const adapter = measured(async () => ({ value: "ok", usage }))
  const { recordAttempt } = await import("@/server/usage/ledger")
  for (const source of ["measured", "simulated"] as const)
    await createGateway({ ...adapter, source })({
      turnId: id,
      deadline: Date.now() + 5000,
      record: recordAttempt(db, id),
    })("intake", "Which curriculum?")
  await migrate(db)
  await migrate(db)
  await db.query("DELETE FROM guest_sessions")
  expect(
    await turn(db, adapter, { spendPerDay: 0.006 })("intake", "Intro"),
  ).toBe("ok")
  await expect(
    turn(replica, adapter, { spendPerDay: 0.006 })("intake", "Intro"),
  ).rejects.toThrow("Model budget exhausted")
})

test("provider cooldown blocks another process without retrying uncertain dispatch", async () => {
  let calls = 0
  const adapter = measured(async () => {
    calls++
    return { failure: "ambiguous", retryAfterMs: 60000 }
  })
  await expect(turn(db, adapter, {})("intake", "Training")).rejects.toThrow()
  await expect(
    turn(replica, adapter, {})("intake", "Training"),
  ).rejects.toThrow()
  expect(calls).toBe(1)
})

test("failed pending ledger write never dispatches or consumes the spend cap", async () => {
  let calls = 0
  const adapter = measured(async () => {
    calls++
    return { value: "ok", usage }
  })
  const budget = { spendPerDay: 0.004 }
  const invoke = createGateway(
    adapter,
    budget,
    db,
  )({
    turnId: crypto.randomUUID(),
    deadline: Date.now() + 5000,
    record: async () => {
      throw Error("Turn unavailable")
    },
  })
  await expect(invoke("intake", "Advice")).rejects.toThrow("Turn unavailable")
  expect(calls).toBe(0)
  expect(await turn(replica, adapter, budget)("intake", "Advice")).toBe("ok")
})

test("unpriced dispatches keep their full ceiling and never appear as free in the ledger", async () => {
  let calls = 0
  const adapter = measured(async () => {
    calls++
    throw Error("Connection interrupted")
  })
  const attempts = new Map<string, Attempt>()
  const budget = { spendPerDay: 0.006 }
  await expect(
    turn(db, adapter, budget, attempts)("intake", "Advice"),
  ).rejects.toThrow("Model unavailable")
  await expect(
    turn(replica, adapter, budget, attempts)("intake", "Advice"),
  ).rejects.toThrow("Model budget exhausted")
  expect(calls).toBe(1)
  expect([...attempts.values()]).toMatchObject([
    { cost: null, result: "failed" },
  ])
})

test("a missing budget migration fails closed before dispatch while doubles stay local", async () => {
  await db.query("DROP TABLE gemini_reservations")
  let calls = 0
  const adapter = measured(async () => {
    calls++
    return { value: "ok", usage }
  })
  await expect(turn(db, adapter, {})("intake", "Advice")).rejects.toThrow(
    "Model budget unavailable",
  )
  expect(calls).toBe(0)
  expect(
    await turn(db, { ...adapter, source: "simulated" }, {})("intake", "Advice"),
  ).toBe("ok")
})

test("a background assessment yields to foreground at 80 percent of daily spend across replicas", async () => {
  const adapter = measured(async () => ({ value: "ok", usage }))
  const budget = { spendPerDay: 0.006 }
  expect(await turn(db, adapter, budget)("sentiment", "Thanks")).toBe("ok")
  await expect(
    turn(replica, adapter, budget)("sentiment", "Thanks".repeat(200)),
  ).rejects.toThrow("Model budget exhausted")
  expect(await turn(db, adapter, budget)("intake", "Advice")).toBe("ok")
})

test("rolling windows release stale reservations without refunding recent calls", async () => {
  const adapter = measured(async () => ({ value: "ok", usage }))
  const budget = { requestsPerDay: 2, requestsPerMinute: 1, spendPerDay: 0.006 }
  const run = () => turn(db, adapter, budget)("intake", "Advice")
  await run()
  await db.query("UPDATE gemini_reservations SET at=now()-interval '2 minutes'")
  await run()
  await db.query("UPDATE gemini_reservations SET at=at-interval '2 minutes'")
  await expect(run()).rejects.toThrow("Model budget exhausted")
  await db.query(
    "UPDATE gemini_reservations SET at=now()-interval '25 hours' WHERE at<now()-interval '3 minutes'",
  )
  expect(await run()).toBe("ok")
})

test("higher cached input rates cannot under-reserve a billable call", async () => {
  const adapter = measured(async () => ({ value: "ok", usage }))
  adapter.price = { ...developmentPrice, categories: { cached: 5 } }
  await expect(
    turn(db, adapter, { spendPerDay: 0.005 })("intake", "Advice"),
  ).rejects.toThrow("Model budget exhausted")
})
