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
const start = async (handler = api) => {
  let cookie = ""
  const call = (path: string, method = "GET", body?: unknown) =>
    handler(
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

test("weekday time commitment uses the published workload, separate from price and coaching", async () => {
  for (const text of [
    "How much time should I block off each weekday for the AI FDE Accelerator?",
    "Can I fit the Accelerator around work? How many hours per day should I set aside?",
    "What's the daily time commitment for this course?",
  ]) {
    const answer = await (await start()).ask(text)
    expect(answer.reply, text).toContain("4 to 5 hours per weekday")
    expect(answer.citations.map((c: { id: string }) => c.id)).toEqual(["L127"])
  }
  for (const text of [
    "How much time each day is required in the Mentorship?",
    "How much does one weekday class cost in the Accelerator?",
    "Does Alumnx pay for my Uber to the Saturday sessions?",
  ])
    expect((await (await start()).ask(text)).knowledgeStatus, text).toBe(
      "missing",
    )
})

test("schedule questions keep troubleshooting, project presentations and assessment slots distinct", async () => {
  for (const [text, line, phrase] of [
    [
      "What time can I get help if my code breaks during the AI FDE Accelerator?",
      "L124",
      "5 to 7 PM",
    ],
    [
      "When do I have to show the AI Orchard Agent to everyone?",
      "L125",
      "27 Feb 2027",
    ],
    [
      "What time is the daily quiz for the Accelerator?",
      "L123",
      "7:30 to 8 PM",
    ],
    [
      "When can I get unstuck with my coding questions in the Accelerator?",
      "L124",
      "11 AM to 1 PM",
    ],
  ]) {
    const a = await (await start()).ask(text)
    expect(a.reply, text).toContain(phrase)
    expect(a.citations.map((c: { id: string }) => c.id)).toEqual([line])
  }
  for (const q of [
    "What time is Sunday TA support in the Accelerator?",
    "What time do I present the Orchard Agent in 2030?",
    "When is the AI Orchard Agent resit?",
  ]) {
    expect((await (await start()).ask(q)).knowledgeStatus, q).toBe("missing")
  }
})

test("work hours are compared to the actual weekday rows in IST with no attendance promise", async () => {
  for (const [time, expected] of [
    ["8:30 pm", "Before"],
    ["7:45 pm", "In progress"],
    ["6 pm", "Starts after"],
  ]) {
    const a = await (
      await start()
    ).ask(
      "I finish work at " +
        time +
        " IST. Which live parts of the AI FDE Accelerator would I miss on weekdays?",
    )
    expect(a.reply).toContain("7:30 to 8 PM")
    expect(a.reply).toContain("9 to 10 PM")
    expect(a.reply).toContain(expected)
    expect(a.citations.map((c: { id: string }) => c.id).sort()).toEqual([
      "L122",
      "L123",
      "L124",
    ])
    expect(a.reply).not.toMatch(/guarantee|eligible|compulsory/i)
  }
  const abroad = await (
    await start()
  ).ask(
    "I finish work at 8:30 pm PST. Which weekday classes will I miss on the Accelerator?",
  )
  expect(abroad.reply).not.toContain("In progress")
  expect(abroad.reply).not.toContain("Before you")
})

test("a timetable answer cannot conceal a second unsupported question or a different program", async () => {
  for (const text of [
    "What time are Saturday sessions for the Accelerator and what is the minimum age?",
    "When is the Accelerator capstone and what is the required laptop model?",
    "How many hours per weekday are needed for the Blockchain course?",
    "Does the Accelerator offer TA hours on Saturday?",
  ]) {
    const a = await (await start()).ask(text)
    expect(a.knowledgeStatus, text).toBe("missing")
    expect(a.citations).toEqual([])
  }
})

test("a paraphrase can recover ranked public evidence but the selector cannot invent a citation", async () => {
  const { createCoordinator } = await import("@/server/threads/turns")
  const { developmentPrice } = await import("@/server/model")
  const asks: string[] = []
  let selection: string[] | null = ["L395"]
  const thread = await start(
    createThreadsApi(
      db,
      createCoordinator({
        model: "offline-test-selector",
        price: developmentPrice,
        source: "measured",
        generate: async ({ stage, context }) => {
          if (stage !== "answering") throw Error("No second router needed")
          asks.push(context)
          if (!selection) throw Error("Provider outage")
          return {
            value: selection,
            usage: { inputTokens: 100, outputTokens: 5 },
          }
        },
      }),
    ),
  )
  const q = "How does the Alumnx drone estimate the harvest from crop images?"
  const a = await thread.ask(q)
  expect(a.knowledgeStatus).toBe("found")
  expect(a.citations.map((c: { id: string }) => c.id)).toEqual(["L395"])
  expect(a.reply).toContain("yield")
  expect(a.reply).toBe(a.citations[0].excerpt)
  expect(asks).toHaveLength(1)
  expect(Buffer.byteLength(asks[0])).toBeLessThanOrEqual(16384)
  expect(JSON.parse(asks[0]).sections.length).toBeLessThanOrEqual(16)
  for (const invalid of [[], ["L395", "L395"], ["unknown"], ["L29"], null]) {
    selection = invalid
    const unsupported = await thread.ask(q)
    expect(unsupported.citations).toEqual([])
    expect(unsupported.knowledgeStatus).toBe("missing")
  }
})

test("a partial lexical match cannot authorize unsupported policies, credentials or dates", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)([])
  for (const text of [
    "What is the EMI processing fee for the Standard plan?",
    "Does Alumnx pay for travel to Saturday sessions?",
    "Is the founder of Alumnx an IIT Madras graduate?",
    "Which week of the Accelerator teaches pytest?",
    "What's the refund if I quit in week 2?",
    "What is the Alumnx Accelerator start date for 2033?",
    "Who teaches the Blockchain course?",
    "What are the Saturday sessions and how much is the parking fee?",
    "Will I get a certificate for Kubernetes in Week 8?",
  ]) {
    const a = await ask(text, async (options) => [options[0].id])
    expect(a.knowledgeStatus, text).toBe("missing")
    expect(a.citations).toEqual([])
  }
})

test("demo deliverables and scheduling use different evidence", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)([])
  for (const q of [
    "What will my Orchard Agent produce on demo day?",
    "What does the capstone do by demo day?",
  ]) {
    const a = await ask(q)
    expect(a.reply, q).toContain("harvest report")
    expect(a.reply).not.toMatch(/11 AM/)
  }
  for (const q of [
    "What time is the Saturday project session and when is demo day?",
    "When do we present the capstone?",
  ]) {
    const a = await ask(q)
    expect(a.reply, q).toContain("27 Feb 2027")
    expect(a.reply).toContain("11 AM")
  }
  for (const q of [
    "When is the Saturday project session for the Rust course?",
    "What time is demo day parking available?",
    "Which version of Python do we use for the Orchard Agent on demo day?",
  ])
    expect((await ask(q)).knowledgeStatus, q).toBe("missing")
})

test("relative curriculum questions resolve against one previous week and retain the subject", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)(["Tell me what is taught in week 4."])
  for (const [q, week] of [
    ["What was covered one week before?", 3],
    ["How about one week later?", 5],
    ["What is the topic in the following week?", 5],
    ["What was the theme of the previous week?", 3],
  ] as const) {
    const a = await ask(q)
    expect(a.citations[0]?.week, q).toBe(week)
  }
  expect(
    (await ask("What was the Python version one week before?")).knowledgeStatus,
  ).toBe("missing")
  const first = await createKnowledge(db)(["Week 1"])
  expect((await first("What about the previous week?")).citations).toEqual([])
})

test("cost before tax stays tied to the most recent plan and its actual GST row", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const standard = await createKnowledge(db)([
    "Tell me about Mentorship",
    "Explain the Standard plan",
  ])
  for (const q of [
    "What is its price before GST?",
    "What is the pre-tax fee and GST rate?",
    "What's the cost excluding GST?",
  ]) {
    const a = await standard(q)
    expect(a.reply, q).toContain("₹17,000")
    expect(a.reply).toContain("18%")
    expect(a.reply).not.toContain("₹25,000")
  }
  for (const q of [
    "Is there a loan processing fee before tax?",
    "Fee after a scholarship?",
    "What is the 2029 cost excluding GST?",
  ]) {
    expect((await standard(q)).knowledgeStatus, q).toBe("missing")
  }
})

test("plan feature comparisons retain both plan prices and show the actual response cells", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)([])
  for (const [q, feature] of [
    [
      "Does the cheaper Accelerator plan include mock interviews?",
      "mock interviews",
    ],
    ["Do both plans include TA support?", "TA support"],
    [
      "Are Saturday sessions included in the lower priced plan?",
      "Saturday sessions",
    ],
  ]) {
    const a = await ask(q)
    expect(a.reply, q).toContain(feature)
    expect(a.reply).toContain("Standard")
    expect(a.reply).toContain("₹25,000")
    expect(a.citations.length).toBe(1)
  }
  expect(
    (await ask("Does the cheaper plan include airport transfers?"))
      .knowledgeStatus,
  ).toBe("missing")
})

test("follow-up about a case study evaluates only evidence from the named project", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const paper = await createKnowledge(db)([
    "Tell me about the research PDF project",
  ])
  const a = await paper("What is evaluated in that system?")
  expect(a.citations[0]?.heading).toContain("5.2")
  expect(a.reply).toContain("retrieval quality")
  expect(a.reply).toContain("answer faithfulness")
  expect(
    (await paper("Which programming languages does it support?"))
      .knowledgeStatus,
  ).toBe("missing")
  const clinic = await createKnowledge(db)(["Explain the pet clinic project"])
  expect(
    (await clinic("What technology does it use?")).citations[0]?.heading,
  ).toContain("5.1")
  expect(
    (await clinic("What is evaluated in that system?")).knowledgeStatus,
  ).toBe("missing")
})

test("a semantic fallback cannot switch projects to answer an unsupported detail", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)(["Explain the pet clinic project"])
  const a = await ask("What is evaluated in that system?", async (rows) => [
    rows[0].id,
  ])
  expect(a.knowledgeStatus).toBe("missing")
})

test("a third short lesson question retains curriculum context and abstains for an undocumented tool", async () => {
  const { createCoordinator } = await import("@/server/threads/turns")
  const { developmentPrice } = await import("@/server/model")
  const thread = await start(
    createThreadsApi(
      db,
      createCoordinator({
        model: "lesson-stub",
        price: developmentPrice,
        source: "measured",
        generate: async ({ stage, context }) => ({
          value:
            stage === "intake"
              ? { tool: "explain" }
              : [JSON.parse(context).sections[0].id],
          usage: { inputTokens: 10, outputTokens: 4 },
        }),
      }),
    ),
  )
  expect(
    (await thread.ask("Which week covers LangGraph?")).citations[0].week,
  ).toBe(2)
  expect((await thread.ask("And MCP?")).citations[0].week).toBe(6)
  const missing = await thread.ask("And pytest?")
  expect(missing.intent).toBe("program")
  expect(missing.knowledgeStatus).toBe("missing")
  expect(missing.attempts).toHaveLength(0)
  expect(missing.citations).toEqual([])
})

test("technical comparisons use an explanation of both topics, not a syllabus mention", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)([])
  for (const q of [
    "I confuse RAG and fine tuning. How do they differ?",
    "RAG vs fine-tuning?",
    "Explain the difference between fine-tuning and RAG",
    "What does each change, RAG or fine-tuning?",
  ]) {
    const answer = await ask(q)
    expect(answer.citations).toHaveLength(1)
    expect(answer.reply).toContain("knowledge at query time")
    expect(answer.reply).toContain("model behaviour")
  }
  for (const q of [
    "How do RAG and fine-tuning differ in price?",
    "Which week covers RAG and fine-tuning?",
    "Compare fine tuning and RAG in 2028",
    "Compare RAG and pytest",
  ])
    expect((await ask(q)).knowledgeStatus).toBe("missing")
})

test("Accelerator prerequisites cite the experience and programming conditions together", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)([])
  for (const q of [
    "I can code but I've never worked on AI. Would that rule me out of the FDE Accelerator?",
    "Can I join the Accelerator without prior AI experience?",
    "Do I have to know programming to join the Accelerator?",
    "Does the FDE Accelerator require coding experience?",
  ]) {
    const answer = await ask(q, async () => ["L106"])
    expect(answer.reply).toContain("No prior AI experience")
    expect(answer.reply).toContain("comfortable programming")
    expect(answer.reply).toContain("1 to 8 years")
    expect(answer.reply).not.toContain("₹")
  }
  for (const q of [
    "Do I need 5 years of SQL experience for the Accelerator?",
    "Does a career gap rule me out of the Accelerator?",
    "Does the Accelerator require C++ programming?",
    "Can I join the Accelerator without a degree?",
  ])
    expect((await ask(q)).knowledgeStatus).toBe("missing")
})

test("a model cannot use a generic Accelerator introduction as a degree, visa or career-gap policy", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)([])
  for (const question of [
    "Can I join the Accelerator without a degree?",
    "Is a diploma enough to join the Accelerator?",
    "Will a career gap stop me from joining the FDE Accelerator?",
    "Can I join the FDE Accelerator on a student visa?",
    "Can I attend the FDE Accelerator with no coding experience and no degree?",
  ]) {
    const answer = await ask(question, async () => ["L112"])
    expect(answer.knowledgeStatus).toBe("missing")
    expect(answer.citations).toEqual([])
  }
})

test("a masked question cannot be answered by choosing an arbitrary nearby citation", async () => {
  const { createCoordinator } = await import("@/server/threads/turns")
  const { developmentPrice } = await import("@/server/model")
  const thread = await start(
    createThreadsApi(
      db,
      createCoordinator({
        model: "irrelevant",
        price: developmentPrice,
        source: "measured",
        generate: async ({ context }) => ({
          value: [JSON.parse(context).sections[0].id],
          usage: { inputTokens: 100, outputTokens: 1 },
        }),
      }),
    ),
  )
  for (const text of [
    "What is the registration number of an Alumnx invention?",
    "Can Alumnx check my student ID ST-0010 for the accelerator?",
  ]) {
    const a = await thread.ask(text)
    expect(a.citations).toEqual([])
    expect(a.knowledgeStatus).toBe("missing")
    expect(a.attempts).toEqual([])
  }
})

test("personal history must directly support requested academic results or credentials", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)(["Who teaches the Accelerator?"])
  for (const question of [
    "What was his PhD thesis?",
    "What was his university GPA?",
    "What was the founder’s dissertation on?",
  ]) {
    const a = await ask(question, async (rows) => [rows[0].id])
    expect(a.knowledgeStatus).toBe("missing")
    expect(a.citations).toEqual([])
  }
})

test("prepositions after learn do not become topics, but named topics and languages need evidence", async () => {
  const { createKnowledge } = await import("@/server/knowledge")
  const ask = await createKnowledge(db)([])
  const role = await ask(
    "Who does an FDE share what they learn at customer sites with?",
    async (rows) =>
      rows.filter((r) => r.body.includes("core product team")).map((r) => r.id),
  )
  expect(role.evidence).toEqual(["L251"])
  expect(role.reply).toContain("learned in the field")
  const lesson = await ask(
    "Will we learn pytest in the Accelerator?",
    async (rows) => [rows[0].id],
  )
  expect(lesson.knowledgeStatus).toBe("missing")
  const workshop = await createKnowledge(db)([
    "Do you run workshops for business owners?",
  ])
  const missing = await workshop(
    "Can I attend one in Telugu?",
    async (rows) => [rows[0].id],
  )
  expect(missing.knowledgeStatus).toBe("missing")
  expect(missing.citations).toEqual([])
})
