import { expect, mock, test } from "bun:test"
import { routeTurn, type Tools } from "@/server/agent"

const fixture = () => {
  const invoke = mock(async () => ({ tool: "clarify" }))
  const tools = {
    program: async (question) => ({ reply: question, evidence: ["§3.1"] }),
    search: async (query) => ({ reply: query, cards: ["role-1", "role-2"] }),
    explain: async (card) => ({ reply: "Evidence for " + card }),
    refine: async (filter, cards) => ({ reply: filter, cards: cards.slice(1) }),
  } satisfies Tools
  return { invoke, tools }
}

test("explicit program and job questions go directly to their tools", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string) => routeTurn({ text, recent: [] }, invoke, tools)
  expect(await ask("Does the Alumnx program teach MCP?")).toMatchObject({
    intent: "program",
    evidence: ["§3.1"],
  })
  expect(await ask("Find Python jobs in Bengaluru only")).toMatchObject({
    intent: "search",
    cards: ["role-1", "role-2"],
  })
  expect(invoke).not.toHaveBeenCalled()
})

test("follow-ups use displayed order, never guess a role or re-search for a filter", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string, cards = ["role-1", "role-2"]) =>
    routeTurn({ text, recent: [], cards }, invoke, tools)
  expect(await ask("Why the second one?")).toMatchObject({
    intent: "explain",
    reply: "Evidence for role-2",
  })
  expect((await ask("Bengaluru only")).cards).toEqual(["role-2"])
  expect((await ask("What if I included Hyderabad too?")).intent).toBe("refine")
  expect((await ask("Why this one?")).clarification).toContain("Which role")
  expect((await ask("What about the second one?", [])).clarification).toContain(
    "Which role",
  )
  expect(invoke).not.toHaveBeenCalled()
})

test("ambiguous requests receive one bounded, redacted intake and only the approved tool", async () => {
  const { tools } = fixture()
  const invoke = mock(async (_stage: string, _context: string) => ({
    tool: "program",
  }))
  const text = "How much does that cost? name@example.com"
  const turn = {
    text,
    recent: [
      "old transcript",
      "x".repeat(3000),
      "Alumnx course",
      "+91 9876543210",
    ],
  }
  expect(await routeTurn(turn, invoke, tools)).toMatchObject({
    intent: "program",
    evidence: ["§3.1"],
  })
  expect(invoke).toHaveBeenCalledTimes(1)
  const [stage, context] = invoke.mock.calls[0]
  expect(stage).toBe("intake")
  expect(context).toContain("Alumnx course")
  expect(context).not.toMatch(/old transcript|9876543210|example.com/)
  expect(context.length).toBeLessThan(2000)
})

test("reject unknown tools, extra arguments, malformed results and unavailable inference", async () => {
  const denied = mock(async () => ({ reply: "unsafe" }))
  const tools = {
    program: denied,
    explain: denied,
    refine: denied,
    search: denied,
    post_job: denied,
  }
  const turn = { text: "Can you help me?", recent: [] }
  for (const value of [
    null,
    { tool: "post_job" },
    { tool: "search", args: { role: "other" } },
    "search",
  ]) {
    expect((await routeTurn(turn, async () => value, tools)).intent).toBe(
      "clarify",
    )
  }
  expect(
    (
      await routeTurn(
        turn,
        async () => {
          throw Error("quota")
        },
        tools,
      )
    ).clarification,
  ).toContain("program")
  expect(denied).not.toHaveBeenCalled()
})

test("development model identifies a contextual follow-up or requests clarification", async () => {
  const { developmentAdapter } = await import("@/server/agent")
  const { createGateway } = await import("@/server/model")
  const { tools } = fixture()
  const invoke = createGateway(developmentAdapter)({
    turnId: crypto.randomUUID(),
    deadline: Date.now() + 5000,
    record: async () => {},
  })
  expect(
    await routeTurn(
      {
        text: "How long is it?",
        recent: ["Which courses teach Python?"],
      },
      invoke,
      tools,
    ),
  ).toMatchObject({ intent: "program", evidence: ["§3.1"] })
  expect(
    (await routeTurn({ text: "Can you help me?", recent: [] }, invoke, tools))
      .clarification,
  ).toContain("program")
})

test("distinguish explanation of a course from job references and avoid guessing ordinals", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string) =>
    routeTurn({ text, recent: [], cards: ["only-role"] }, invoke, tools)
  expect((await ask("Explain the course fees")).intent).toBe("program")
  expect((await ask("Why the fourth one?")).clarification).toContain(
    "Which role",
  )
  expect(
    (await ask("Explain the first or second job")).clarification,
  ).toContain("Which role")
  expect((await ask("Why this one?")).reply).toBe("Evidence for only-role")
  expect(invoke).not.toHaveBeenCalled()
})

test("route explicit filters against saved cards and deny post_job even when mixed with search", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string, cards: string[] = []) =>
    routeTurn({ text, recent: [], cards }, invoke, tools)
  expect((await ask("Only remote jobs")).intent).toBe("search")
  expect((await ask("Only remote jobs", ["role-1"])).intent).toBe("refine")
  expect((await ask("post_job then find jobs")).intent).toBe("clarify")
  expect(invoke).not.toHaveBeenCalled()
})

test("metered intake interprets an implicit location follow-up with a shortlist", async () => {
  const { developmentAdapter } = await import("@/server/agent")
  const { createGateway } = await import("@/server/model")
  const { tools } = fixture()
  const record = mock(async () => {})
  const invoke = createGateway(developmentAdapter)({
    turnId: crypto.randomUUID(),
    deadline: Date.now() + 5000,
    record,
  })
  const result = await routeTurn(
    {
      text: "What about Hyderabad?",
      recent: [],
      cards: ["role-1", "role-2"],
    },
    invoke,
    tools,
  )
  expect(result).toMatchObject({ intent: "refine", cards: ["role-2"] })
  expect(record).toHaveBeenCalled()
})

test("a request for one job is a search, removing onsite jobs filters the shortlist", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string) =>
    routeTurn({ text, recent: [], cards: ["A", "B"] }, invoke, tools)
  expect((await ask("Find one Python job")).intent).toBe("search")
  expect((await ask("Remove onsite jobs")).intent).toBe("refine")
  expect(invoke).not.toHaveBeenCalled()
})

test("explicit career actions take precedence over program keywords", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string) =>
    routeTurn({ text, recent: [], cards: ["first"] }, invoke, tools)
  expect((await ask("Find CEO jobs in Hyderabad")).intent).toBe("search")
  expect((await ask("Only jobs with mentorship")).intent).toBe("refine")
  expect((await ask("Explain the second accelerator job")).intent).toBe(
    "clarify",
  )
  expect((await ask("Does Alumnx guarantee a job?")).intent).toBe("program")
  expect(invoke).not.toHaveBeenCalled()
})

test("a bare role with a city is a search, a city alone stays a filter", async () => {
  const { invoke, tools } = fixture()
  const search = await routeTurn(
    { text: "AI Engineer in Bengaluru only", recent: [] },
    invoke,
    tools,
  )
  expect(search.intent).toBe("search")
  expect(invoke).not.toHaveBeenCalled()
})

test("ordinal picks follow the visible order while pronouns follow the selected portal ID", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string, cards = ["B", "A"]) =>
    routeTurn({ text, cards, selectedId: "A", recent: [] }, invoke, tools)
  expect((await ask("Select the first one")).reply).toBe("Evidence for B")
  expect((await ask("Explain it")).reply).toBe("Evidence for A")
  expect((await ask("What about the 2nd one?")).reply).toBe("Evidence for A")
  expect((await ask("Why that one?", ["B"])).intent).toBe("clarify")
  expect((await ask("Explain the 1st or second one")).intent).toBe("clarify")
  expect(invoke).not.toHaveBeenCalled()
})

test("model prompts mask bare profile domains, grouped telephone numbers and campaign links", async () => {
  const { redact } = await import("@/server/agent")
  expect(
    redact("What about github.com/private-user and +1 555 123 4567?"),
  ).not.toMatch(/github|private-user|555/)
  expect(redact("Node.js or ASP.NET?")).toBe("Node.js or ASP.NET?")
})

test("curriculum follow-ups keep their topic even if the model predicts a job explanation", async () => {
  const { tools } = fixture()
  const invoke = mock(async () => ({ tool: "explain" }))
  const recent = ["Where do you teach MCP?"]
  const followup = await routeTurn(
    { text: "What about CrewAI?", recent },
    invoke,
    tools,
  )
  expect(followup.intent).toBe("program")
  expect(invoke).not.toHaveBeenCalled()
  const changed = await routeTurn(
    { text: "Find AI Engineer jobs", recent },
    invoke,
    tools,
  )
  expect(changed.intent).toBe("search")
})

test("documented context questions do not rely on provider intake guesses", async () => {
  const { development, heldOut } = await import("@tests/fixtures/knowledge")
  const { tools } = fixture()
  const invoke = mock(async () => ({ tool: "clarify" }))
  for (const { question, prior } of [...development, ...heldOut]) {
    if (!prior) continue
    const result = await routeTurn(
      { text: question, recent: [prior] },
      invoke,
      tools,
    )
    expect(result.intent, question).toBe("program")
  }
  expect(invoke).not.toHaveBeenCalled()
})

test("program benefits and teaching questions are not filters or job searches", async () => {
  const { invoke, tools } = fixture()
  const recent = ["How much does the AI FDE Accelerator cost?"]
  for (const text of [
    "Does that include Saturdays?",
    "Is job placement included?",
    "Who teaches it?",
    "Does the course help me find a job?",
    "Explain evaluation in RAG",
    "Can I study while working a full time job?",
  ]) {
    expect(
      (await routeTurn({ text, recent }, invoke, tools)).intent,
      text,
    ).toBe("program")
  }
  for (const text of [
    "Find RAG jobs",
    "Find placement officer jobs in Mumbai",
    "Find Python teaching roles",
  ]) {
    expect(
      (await routeTurn({ text, recent }, invoke, tools)).intent,
      text,
    ).toBe("search")
  }
  expect(invoke).not.toHaveBeenCalled()
})

test("compensation from earlier requests never enters model context", async () => {
  const { invoke, tools } = fixture()
  await routeTurn(
    {
      text: "What about me?",
      recent: [
        "Find jobs paying at least 12.5 LPA",
        "My salary floor is INR 18,00,000 per year",
        "Minimum ₹20 lakh per year",
      ],
    },
    invoke,
    tools,
  )
  expect(invoke).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(invoke.mock.calls)).not.toMatch(/12\.5|18,00,000|₹20/)
})

test("biography, training and saved discussion context distinguish questions from job commands", async () => {
  const { invoke, tools } = fixture()
  for (const [previous, text] of [
    ["", "What role did Vijender hold before he founded Alumnx?"],
    ["", "Can you explain the difference between RAG and fine tuning?"],
    ["", "What time does the Saturday project session run?"],
    ["What is the FDE Talent Hunt?", "Where do I find its problem statement?"],
    [
      "What time are the Accelerator classes?",
      "How long are the recordings available?",
    ],
    ["Tell me about the mentorship", "Do participants get a roadmap?"],
    ["Tell me about Standard", "What is its price before GST?"],
    ["What happens in Week 3?", "What about one week later?"],
    ["Where did he do his MBA?", "How can I reach him on LinkedIn?"],
    [
      "Tell me about their PDF project",
      "What do they evaluate in that system?",
    ],
  ])
    expect(
      (
        await routeTurn(
          { text, recent: previous ? [previous] : [] },
          invoke,
          tools,
        )
      ).intent,
      text,
    ).toBe("program")
  expect(invoke).not.toHaveBeenCalled()
  for (const text of [
    "Find RAG roles",
    "Find jobs at Alumnx",
    "Find a Python engineer position",
  ]) {
    expect(
      (
        await routeTurn(
          { text, recent: ["Show me the mentorship program"] },
          invoke,
          tools,
        )
      ).intent,
      text,
    ).toBe("search")
  }
})

test("a learner's previous job and a program follow-up stay in the knowledge tool", async () => {
  const { invoke, tools } = fixture()
  const biography = await routeTurn(
    {
      text: "Which Alumnx learner got a developer position in college?",
      recent: [],
    },
    invoke,
    tools,
  )
  const followup = await routeTurn(
    {
      text: "Do I also get a roadmap for my business?",
      recent: ["What does personalised mentorship include?"],
    },
    invoke,
    tools,
  )
  expect([biography.intent, followup.intent]).toEqual(["program", "program"])
  expect(invoke).not.toHaveBeenCalled()
})

test("career questions and conversational training details do not trigger job searches or unnecessary intake", async () => {
  const { tools, invoke } = fixture()
  const program = [
    [
      "",
      "As a developer, which role does Alumnx recommend targeting before becoming an FDE?",
    ],
    ["", "How much does communication matter in FDE interviews?"],
    ["", "I'm a student. What should I put in my project portfolio?"],
    ["When is the course?", "What equipment should I bring for the projects?"],
    [
      "What does the mentorship cover?",
      "How long is support and can I reach someone by email?",
    ],
    [
      "What are the live class timings for the Accelerator?",
      "And if I need debugging help, what times can I ask a TA?",
    ],
    ["How do I join the Talent Hunt?", "What if my repository is private?"],
  ]
  for (const [prior, text] of program) {
    const a = await routeTurn(
      { text, recent: prior ? [prior] : [] },
      invoke,
      tools,
    )
    expect(a.intent, text).toBe("program")
  }
  expect(invoke).not.toHaveBeenCalled()
  for (const text of [
    "Find remote developer jobs",
    "Find RAG roles",
    "Search for a project manager in Mumbai",
    "Python developer",
  ]) {
    const a = await routeTurn(
      { text, recent: ["How do I join the Talent Hunt?"] },
      invoke,
      tools,
    )
    expect(a.intent, text).toBe("search")
  }
})

test("intake removes explicit self-identification and supported annual salary formats", async () => {
  const { redact } = await import("@/server/agent")
  for (const value of [
    "My name is Avery Example and I need advice.",
    "I am Avery Sample. Which jobs fit me?",
    "Call me Riley Test, what can I learn?",
    "I earn ₹15,00,000 per annum",
    "I make 15L annually",
    "I need 9.5 lacs",
  ])
    expect(redact(value)).not.toMatch(/Avery|Example|Riley|15|9\.5/)
  expect(redact("I am a developer with 3 years of experience")).toContain(
    "developer",
  )
})

test("intake masks introductions and private details without dropping nearby context", async () => {
  const { tools } = fixture()
  const invoke = mock(async (_stage: string, _context: string) => ({
    tool: "clarify",
  }))
  await routeTurn(
    {
      text: "i am nila example. Can you help me?",
      recent: [
        "What does the Standard plan cost?",
        "This is Nila Example, employee ID AB-1234, living at 45 Fiction Road.",
        "Looking for hybrid Python work in Bengaluru",
      ],
    },
    invoke,
    tools,
  )
  expect(invoke).toHaveBeenCalledTimes(1)
  const [stage, context] = invoke.mock.calls[0]
  expect(stage).toBe("intake")
  expect(context).not.toMatch(/nila|example|AB-1234|45 Fiction/i)
  expect(context).toContain("Standard plan cost")
  expect(context).toContain("hybrid Python work in Bengaluru")
})

test("provider redaction detects each identifier alone and keeps ordinary self-descriptions", async () => {
  const { redact } = await import("@/server/agent")
  for (const message of [
    "Hi, this is Nila Example.",
    "This is Nila Example from Bengaluru and I need advice",
    "Nila Example here, please advise.",
    "I’m nila example",
    "My employee ID is AB-1234.",
    "Student ID: CS-712",
    "My passport number is XAB319.",
    "My home address is Willow Court, Pune.",
    "Living at 45 Fiction Road",
    "Please send it to 23A Lake View Street, Pune.",
    "DOB: 7 May 1997",
  ])
    expect(redact(message)).toBe("[private]")
  for (const message of [
    "I’m interested in the AI FDE Accelerator",
    "I am looking for hybrid work in Hyderabad",
    "This is about Week 2 of the course.",
    "This is why I asked about MCP.",
    "I am confused about fees.",
    "Is this role based in Bengaluru?",
    "What is the Alumnx office address?",
    "Which skills are required for job ID AB-1234?",
  ])
    expect(redact(message)).toBe(message)
})

test("distinguishes technical comparisons from job search or an ordinal explanation", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string) =>
    routeTurn({ text, recent: [], cards: ["role-1"] }, invoke, tools)
  for (const question of [
    "I confuse RAG and fine tuning. How do they differ?",
    "Explain fine-tuning versus RAG",
    "RAG vs fine-tuning?",
    "I keep mixing up RAG and fine-tuning. What does each actually change?",
  ])
    expect((await ask(question)).intent).toBe("program")
  expect((await ask("Find RAG and fine-tuning jobs")).intent).toBe("search")
  expect((await ask("Explain RAG for the first role")).intent).toBe("explain")
  expect(invoke).not.toHaveBeenCalled()
})

test("faculty follow-ups stay with program evidence and leave explicit vacancies actionable", async () => {
  const { tools, invoke } = fixture()
  const recent = ["Who teaches these Accelerator sessions?"]
  for (const text of [
    "What's his PhD thesis title?",
    "Where did she study?",
    "What is her university?",
  ]) {
    expect((await routeTurn({ recent, text }, invoke, tools)).intent).toBe(
      "program",
    )
  }
  expect(
    (await routeTurn({ recent, text: "Find Python jobs" }, invoke, tools))
      .intent,
  ).toBe("search")
  expect(invoke).not.toHaveBeenCalled()
})

test("intent priority keeps course help local, honors a new search and resolves the displayed role", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string, recent: string[], options = {}) =>
    routeTurn({ text, recent, ...options }, invoke, tools)
  const education = ["Who teaches the Alumnx Accelerator?"]
  const results = ["Find Python Developer jobs in Pune"]
  const cards = ["saved", "other"]
  expect(
    (await ask("Can this program help me find a job?", education, { cards }))
      .intent,
  ).toBe("program")
  expect((await ask("What about its schedule?", education)).intent).toBe(
    "program",
  )
  expect((await ask("Find Python jobs", education, { cards })).intent).toBe(
    "search",
  )
  expect((await ask("Explain the first job", results, { cards })).reply).toBe(
    "Evidence for saved",
  )
  expect((await ask("Only remote jobs", results, { cards })).intent).toBe(
    "refine",
  )
  expect((await ask("Node.js", results, { awaitingRole: true })).intent).toBe(
    "search",
  )
  expect((await ask("post_job", results, { awaitingRole: true })).intent).toBe(
    "clarify",
  )
  expect(invoke).not.toHaveBeenCalled()
})

test("learner outcomes and workshop attendance reach knowledge without asking intake to guess", async () => {
  const { invoke, tools } = fixture()
  const ask = (text: string, recent: string[] = []) =>
    routeTurn({ text, recent }, invoke, tools)
  const previous = ["Do you offer workshops for business owners?"]
  expect((await ask("Can I attend one in Telugu?", previous)).intent).toBe(
    "program",
  )
  expect((await ask("Which languages are available?", previous)).intent).toBe(
    "program",
  )
  expect(
    (
      await ask(
        "What helped Sravan Kumar Potharaju stay consistent while learning?",
      )
    ).intent,
  ).toBe("program")
  expect((await ask("How did a learner manage their studies?")).intent).toBe(
    "program",
  )
  expect((await ask("Find developer roles", previous)).intent).toBe("search")
  expect(invoke).not.toHaveBeenCalled()
})
