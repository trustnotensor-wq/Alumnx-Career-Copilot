import { afterAll, beforeAll, expect, test } from "bun:test"
import { Pool } from "pg"
import { migrate } from "@db/threads/migrate"
import { createThreadsApi } from "@/server/threads/api"
import { officialSource } from "@db/knowledge/schema"

const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || !new URL(connectionString).pathname.endsWith("_test"))
  throw Error("Use a test database")
const schema = "kb_chat_" + crypto.randomUUID().replaceAll("-", "")
const db = new Pool({ connectionString, options: "-c search_path=" + schema })
beforeAll(async () => {
  await db.query("CREATE SCHEMA " + schema)
  await migrate(db)
})
afterAll(async () => {
  await db.query("DROP SCHEMA " + schema + " CASCADE")
  await db.end()
})

test("repeatable migration seeds the official reviewed revision", async () => {
  await migrate(db)
  expect(
    (await db.query("SELECT source,id FROM kb_revisions WHERE active")).rows,
  ).toEqual([
    {
      source: officialSource,
      id: "50a1c1b8602f7b286cad32a2848a80ebf04a11be26252dbe6e8bc171a5383268",
    },
  ])
})

test("answer contains only pinned supporting words, and no unsupported lesson", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)([])
  const answer = await ask("Where do you teach LangGraph?")
  expect(answer.knowledgeStatus).toBe("found")
  expect(answer.citations).toMatchObject([
    {
      source: officialSource,
      reviewed: "2026-12-29",
      week: 2,
      heading: expect.stringContaining("3.1"),
    },
  ])
  expect(answer.reply).toEqual(answer.citations[0].excerpt)
  expect(answer.reply).toContain("LangGraph")
  expect(await ask("Which week covers pytest?")).toMatchObject({
    knowledgeStatus: "missing",
    citations: [],
    reply: "I couldn’t find that in the Alumnx Knowledge Base.",
  })
})

test("outages are distinct from absent facts, including on warm cache hits", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const pin = createKnowledge(db)
  const ask = await pin([])
  expect((await ask("Who founded Alumnx?")).knowledgeStatus).toBe("found")
  await db.query("ALTER TABLE kb_sections RENAME TO paused_sections")
  try {
    expect(await ask("Who founded Alumnx?")).toMatchObject({
      knowledgeStatus: "unavailable",
      citations: [],
    })
  } finally {
    await db.query("ALTER TABLE paused_sections RENAME TO kb_sections")
  }
})

const api = createThreadsApi(db)
const start = async () => {
  let cookie = ""
  const call = (path: string, method = "GET", body?: unknown) =>
    api(
      new Request("http://localhost/api/threads" + path, {
        method,
        headers: { cookie },
        body: JSON.stringify(body),
      }),
    )
  cookie = (await call("")).headers.get("set-cookie")!.split(";")[0]
  const path = "/" + (await (await call("", "POST")).json()).id
  return {
    ask: async (text: string, requestId = crypto.randomUUID()) =>
      (await call(path + "/turns", "POST", { text, requestId })).json(),
    history: async () => (await call(path)).json(),
  }
}

test("program tool commits inspectable evidence and replays it unchanged", async () => {
  const chat = await start()
  const id = crypto.randomUUID()
  const first = await chat.ask("Who founded Alumnx?", id)
  expect(first).toMatchObject({
    intent: "program",
    knowledgeStatus: "found",
    citations: [{ source: officialSource }],
    attempts: [],
  })
  expect(first.reply).toContain("Vijender Pochampally")
  expect(await chat.ask("Who founded Alumnx?", id)).toEqual(first)
  expect((await chat.history()).turns).toEqual([first])
})

test("a successful import changes new turns only, and a failed one preserves the active answer", async () => {
  const { importKnowledge } = await import("@/server/knowledge/import")
  const md = await Bun.file("content/knowledge/alumnx.md").text()
  const first = await start()
  const second = await start()
  const id = crypto.randomUUID()
  const question = "Where do you teach LangGraph?"
  const pinned = await first.ask(question, id)
  expect(pinned.citations[0].reviewed).toBe("2026-12-29")
  const other = await second.ask(question)
  expect(other.citations).toEqual(pinned.citations)
  expect(other.id).not.toEqual(pinned.id)
  const updated = await importKnowledge(
    db,
    md.replace("Building AI Agents", "Updated agent theme"),
    "2026-12-31",
  )
  expect(await first.ask(question, id)).toEqual(pinned)
  expect((await first.history()).turns).toEqual([pinned])
  const next = await first.ask(question)
  expect(next.reply).toContain("Updated agent theme")
  expect(next.citations[0]).toMatchObject({
    reviewed: "2026-12-31",
    revision: updated,
  })
  await expect(
    importKnowledge(db, "No curriculum", "2027-01-01"),
  ).rejects.toThrow()
  expect((await second.ask(question)).citations).toEqual(next.citations)
  expect((await first.history()).turns).toEqual([pinned, next])
})

test("respect requested dates and multiple plans, and answer placement guarantees only from the KB", async () => {
  const { ask } = await start()
  expect(await ask("Does Alumnx guarantee a job?")).toMatchObject({
    intent: "program",
    reply: expect.stringContaining("We do not guarantee a job."),
  })
  expect(
    await ask("How many leaders can attend the 2030 mentorship cohort?"),
  ).toMatchObject({ knowledgeStatus: "missing", citations: [] })
  const plans = await ask(
    "What is the Alumnx fee for Standard and Placement Support?",
  )
  expect(plans.reply).toContain("₹20,060")
  expect(plans.reply).toContain("₹25,000")
  expect(plans.citations).toHaveLength(2)
})

test("clarified fee plans resolve only within their own conversation", async () => {
  const one = await start()
  const two = await start()
  expect(await one.ask("What are the Alumnx fees?")).toMatchObject({
    knowledgeStatus: "clarify",
    citations: [],
  })
  expect((await one.ask("Standard")).reply).toContain("₹20,060")
  expect((await two.ask("Standard")).reply).not.toContain("₹20,060")
  expect((await one.ask("How much does it cost?")).reply).toContain("₹20,060")
})

test("a quoted graduate's own words are attributed to the right person", async () => {
  const chat = await start()
  const turn = await chat.ask("What did Deepanshu Sonwane say?")
  expect(turn).toMatchObject({
    knowledgeStatus: "found",
    citations: [{ heading: expect.stringContaining("5.6") }],
  })
  expect(turn.reply).toContain("Deepanshu Sonwane")
  expect(turn.reply).not.toContain("Sravan Kumar")
})

test("a missing fact identifies the examined revision without attaching unrelated citations", async () => {
  const chat = await start()
  const result = await chat.ask("Which week covers pytest?")
  const active = (
    await db.query("SELECT id,reviewed::text FROM kb_revisions WHERE active")
  ).rows[0]
  expect(result).toMatchObject({
    knowledgeStatus: "missing",
    examined: {
      revision: active.id,
      reviewed: active.reviewed,
      source: officialSource,
    },
    citations: [],
  })
})

test("conflicting fees request clarification without quoting either amount", async () => {
  const chat = await start()
  await db.query(`INSERT INTO kb_sections(revision,id,heading,program,body)
    SELECT revision,'other-price',heading,program,replace(body,'20,060','99,000')
    FROM kb_sections JOIN kb_revisions ON kb_revisions.id=revision
    WHERE active AND kb_sections.id='L106'`)
  try {
    const answer = await chat.ask(
      "What is the Standard AI FDE Accelerator fee?",
    )
    expect(answer).toMatchObject({
      knowledgeStatus: "conflict",
      citations: [],
      clarification: expect.stringContaining("?"),
    })
    expect(answer.reply).not.toContain("₹")
  } finally {
    await db.query("DELETE FROM kb_sections WHERE id='other-price'")
  }
})

test("conversational questions resolve to the same dated evidence and preserve unrelated qualifiers", async () => {
  for (const [question, fact] of [
    [
      "What will I pay for the standard track of the AI FDE Accelerator?",
      "₹20,060",
    ],
    ["How much would the Standard track cost me?", "₹20,060"],
    ["Do you guys cover LangGraph?", "Week 2"],
    ["Do you cover CrewAI?", "Week 2"],
    ["Is Lang Chain included in the syllabus?", "Week 2"],
    ["Does Alumnx cover vector embeddings?", "Week 4"],
    ["When does the next batch begin?", "18 Jan"],
  ]) {
    const answer = await (await start()).ask(question)
    expect(answer, question).toMatchObject({
      intent: "program",
      knowledgeStatus: "found",
      attempts: [],
    })
    expect(answer.reply, question).toContain(fact)
    expect(answer.citations[0].source).toBe(officialSource)
    expect(answer.reply).toBe(answer.citations[0].excerpt)
  }

  for (const question of [
    "Do you cover pytest?",
    "Is the Standard plan refundable?",
    "What is the cancellation fee for the placement support plan?",
    "Does the 2030 Accelerator begin in April?",
  ]) {
    expect(await (await start()).ask(question), question).toMatchObject({
      intent: "program",
      knowledgeStatus: "missing",
      citations: [],
    })
  }
})

test("compound answers cite each supporting row, deduplicate repeated facts and bound dispatch", async () => {
  const { ask } = await start()
  const answer = await ask(
    "When does the AI FDE Accelerator begin and how much is the Standard fee?",
  )
  expect(answer.knowledgeStatus).toBe("found")
  expect(answer.citations).toHaveLength(2)
  expect(answer.citations[0].excerpt).toContain("18 Jan")
  expect(answer.citations[1].excerpt).toContain("₹20,060")
  expect(answer.citations[0].revision).toBe(answer.citations[1].revision)
  expect(
    await ask("When does the Accelerator begin and when does it end?"),
  ).toMatchObject({
    citations: [{ excerpt: expect.stringContaining("26 Feb") }],
  })
  expect(
    (await ask("What is the Standard fee and does it cover a refund?"))
      .knowledgeStatus,
  ).toBe("missing")
  expect(
    (
      await ask(
        "What is Alumnx? Who founded it? What is the fee? Where is the office?",
      )
    ).knowledgeStatus,
  ).toBe("clarify")
})

test("price follow-ups cannot leak unrelated rows through shared description words", async () => {
  const { ask } = await start()
  expect((await ask("How much is placement support?")).reply).toContain(
    "₹25,000",
  )
  const standard = await ask("And the Standard one?")
  expect(standard.reply).toContain("₹20,060")
  expect(standard.reply).not.toContain("₹1,25,000")
  expect(
    (await ask("What is the Standard fee for managers with mock interviews?"))
      .knowledgeStatus,
  ).toBe("missing")
  expect(
    (await ask("What is the Standard fee for senior professionals?"))
      .knowledgeStatus,
  ).toBe("missing")
  expect((await ask("What is the Mentorship cost?")).reply).toContain(
    "₹1,25,000",
  )
  expect((await ask("And how much is the accelerator?")).knowledgeStatus).toBe(
    "clarify",
  )
})

// Frozen adversarial review, initial run 4/8 supported and 5/8 unsupported.
// Reuse these as regressions only. The misleading week/date collisions
// intentionally probe numbering and ordering separately from lexical overlap.
const independentCases: [string, RegExp | null][] = [
  ["Who teaches the live Accelerator sessions?", /Vijender/i],
  ["Does Alumnx offer corporate workshops online?", /online/i],
  [
    "What time is the daily interview prep in the Accelerator?",
    /7:30 to 8 PM/i,
  ],
  ["What do I build in Week 1 of the Accelerator?", /eCommerce chatbot/i],
  ["How does Vijender support the top 10 graduates?", /personal referral/i],
  [
    "What is the role of an FDE at a customer site according to Alumnx?",
    /customer.*(?:workflow|team|environment)/i,
  ],
  ["Which company hired alumnus Vamsi Vardhan?", /Tradl/i],
  [
    "What does the Alumnx Standard plan include besides classes?",
    /assessment|interview prep|personal referral/i,
  ],
  ["Which companies did Vijender work for before TCS?", null],
  ["What do we build in Week 0 of the Accelerator?", null],
  ["What project is in Week 22 of the Accelerator?", null],
  ["What is the Week 2 project in the Personalised AI Mentorship?", null],
  ["Which week teaches LangGraph Studio?", null],
  ["What is the Singapore office address for Alumnx?", null],
  ["What was the founder salary before Deloitte?", null],
  ["How much is the standard fee after the group discount?", null],
]
test.each(independentCases)(
  "independent review: %s",
  async (question, expected) => {
    const answer = await (await start()).ask(question)
    expect(answer.status).toBe("completed")
    if (!expected) {
      expect(answer.knowledgeStatus).toBe("missing")
      expect(answer.citations).toHaveLength(0)
      return
    }
    expect(answer.knowledgeStatus).toBe("found")
    expect(answer.reply).toMatch(expected)
    expect(
      answer.citations.some((c: { excerpt: string }) =>
        expected.test(c.excerpt),
      ),
    ).toBe(true)
  },
)

test("workshop inclusion questions are not job filters, even when asking about a city", async () => {
  const { ask } = await start()
  expect(
    await ask("Do the corporate workshops include on-site training in Dubai?"),
  ).toMatchObject({
    intent: "program",
    knowledgeStatus: "missing",
    citations: [],
  })
})

test("non-curriculum follow-ups require the right project and a supported range", async () => {
  const { ask } = await start()
  const portfolio = await ask("What should an Alumnx portfolio README explain?")
  expect(portfolio.reply).toContain("trade-offs")
  expect(portfolio.citations[0].id).toBe("L269")
  await ask("Tell me about Alumnx's algorithmic trading project.")
  expect((await ask("What language is it written in?")).reply).toContain(
    "Python",
  )
  await ask("Tell me about the Alumnx capacitor conveyor project.")
  expect((await ask("What language is it written in?")).citations).toEqual([])
  await ask("What does Alumnx recommend for freshers?")
  expect(
    (await ask("What about early-career engineers with 3 years of experience?"))
      .reply,
  ).toContain("associate FDE")
  await ask("What does Alumnx recommend for freshers?")
  expect(
    (await ask("What about early-career engineers with 9 years of experience?"))
      .knowledgeStatus,
  ).toBe("missing")
})

test("secondary topics do not drop unknown qualifiers", async () => {
  for (const question of [
    "What is the Alumnx pet clinic appointment fee?",
    "Does the Alumnx capacitor camera read serial numbers?",
    "Can the Alumnx pet clinic accept X-rays on WhatsApp?",
    "What is the FDE Talent Hunt GitHub repository size limit?",
    "Does Vijender guarantee a personal referral after the Accelerator?",
  ]) {
    const answer = await (await start()).ask(question)
    expect(answer.knowledgeStatus, question).toBe("missing")
    expect(answer.citations).toEqual([])
  }
})
