import { expect, test } from "bun:test"
import { learningRequest } from "@/server/agent/learning-request"

test("separate résumé comparisons and prioritization from curriculum requests", () => {
  expect(
    learningRequest("What skills am I missing for these jobs?", false),
  ).toMatchObject({ kind: "gaps", lessons: false })
  expect(
    learningRequest("Which skill should I learn first and why?", true),
  ).toMatchObject({ kind: "priority", lessons: false })
  expect(learningRequest("What should I learn first?", false)?.kind).toBe(
    "priority",
  )
  expect(
    learningRequest("Does Alumnx teach these skills?", true)?.lessons,
  ).toBe(true)
  expect(
    learningRequest("Where exactly in the curriculum?", true)?.lessons,
  ).toBe(true)
  expect(
    learningRequest(
      "Which skill appears in both listings but isn’t on my résumé? Does Alumnx teach it?",
      false,
    ),
  ).toMatchObject({ kind: "shared", lessons: true })
  expect(learningRequest("And MCP and pytest?", true)?.kind).toBe("named")
  for (const text of [
    "And MCP?",
    "Where do you teach LangGraph?",
    "Find Python jobs",
    "What is the curriculum?",
    "What if I include Hyderabad?",
  ])
    expect(learningRequest(text, false)).toBeNull()
})

import { learningTurn } from "@/server/agent/learning"
import { extractResume } from "@/server/profile/extract"
import { shortlist } from "@/server/jobs/shortlist"

const example = await Bun.file(
  "specs/implementation-plan/alumnx-career-copilot/two-cities.json",
).json()
const profile = { ...extractResume(example.candidate.resumeText), revision: 1 }
const source = await shortlist(
  async (method) =>
    example.observedResponses.find(
      (x: { method: string }) => x.method === method,
    ).text,
  "Find AI Engineer jobs",
  Date.now() + 5000,
  null,
  profile,
)
const context = {
  profile,
  preferences: {
    snapshotId: "saved",
    revision: 1,
    confirmed: {
      keyword: "AI Engineer",
      city: "Bengaluru or Hyderabad",
      mode: null,
    },
  },
  selectionId: "turn",
  cards: ["7896e8d9", "4840f21c"],
  loadSource: async () => source,
  lessons: async () => {
    throw Error("Unrequested lesson lookup")
  },
}
test("compare supported displayed cards only, rank by frequency and reject stale or excluded evidence", async () => {
  const text = "Which skill should I learn first and why?"
  const req = learningRequest(text, false)!
  const result = await learningTurn(req, { ...context, text })
  expect(result?.reply).toContain("LangGraph")
  expect(result?.reply).toContain("2 of 2")
  expect(result?.gapReport?.matched.map((f) => f.value)).toContain("Python")
  expect(result?.gapReport?.gaps.map((g) => g.skill)).not.toContain("Python")
  for (const patch of [
    { profile: { ...profile, revision: 2 } },
    { cards: ["6d47c2c5"] },
    { cards: ["other-thread"] },
    { cards: [] },
  ]) {
    expect(
      (await learningTurn(req, { ...context, text, ...patch }))?.intent,
    ).toBe("clarify")
  }
})

test("one job, both jobs, explicit ordinals and follow-ups bind to the displayed set", async () => {
  const preferences = { ...context.preferences, selectedId: "4840f21c" }
  const ask = (
    text: string,
    learning?: import("@/server/agent/learning").LearningScope,
  ) =>
    learningTurn(learningRequest(text, !!learning)!, {
      ...context,
      text,
      preferences,
      learning,
    })
  const selected = await ask("What skills am I missing for this job?")
  expect(selected?.learning?.ids).toEqual(["4840f21c"])
  const group = await ask("What skills am I missing for these jobs?")
  expect(group?.learning?.ids).toEqual(context.cards)
  expect(
    (await ask("Which skill should I learn first and why?", group?.learning))
      ?.learning?.ids,
  ).toEqual(context.cards)
  expect(
    (await ask("Which skills am I missing for the first job?"))?.learning?.ids,
  ).toEqual(["7896e8d9"])
  expect(
    (await ask("Which skills am I missing for the third job?"))?.intent,
  ).toBe("clarify")
  expect(
    (await ask("Which skills am I missing for the first or second job?"))
      ?.intent,
  ).toBe("clarify")
})

test("lesson scope follows the shared gap, named skills, then exact locations", async () => {
  const lookups: string[][] = []
  const ask = (
    text: string,
    learning?: import("@/server/agent/learning").LearningScope,
  ) =>
    learningTurn(learningRequest(text, !!learning)!, {
      ...context,
      text,
      learning,
      lessons: async (skills) => {
        lookups.push(skills)
        return {
          reply: "Partial knowledge",
          clarification: null,
          knowledgeStatus: "missing",
          citations: [],
          evidence: [],
        }
      },
    })
  const shared = await ask(example.conversation[4].user)
  expect(lookups).toEqual([["LangGraph"]])
  expect(shared?.reply).toContain("2 of 2")
  expect(shared?.reply).toContain("Partial knowledge")
  const named = await ask("And MCP and pytest?", shared?.learning)
  expect(lookups[1].sort()).toEqual(["MCP", "pytest"])
  await ask("Where exactly in the curriculum?", named?.learning)
  expect(lookups[2].sort()).toEqual(["MCP", "pytest"])
  expect(await ask("And the program fees?", named?.learning)).toBeNull()
})

test("priority language preserves ordinals and both-job scope", async () => {
  for (const [text, ids] of [
    ["What should I study first?", context.cards],
    ["What should I focus on first for both roles?", context.cards],
    ["What should I learn first for the first job?", context.cards.slice(0, 1)],
  ] as const) {
    expect(
      (await learningTurn(learningRequest(text, false)!, { ...context, text }))
        ?.learning?.ids,
    ).toEqual(ids)
  }
  expect(
    learningRequest("What skills am I missing for both jobs?", false)?.kind,
  ).toBe("gaps")
})
test("explicit curriculum topics override prior focus even for evidenced skills", async () => {
  const learning = {
    selectionId: "turn",
    ids: context.cards,
    focus: ["LangGraph"],
  }
  for (const [text, expected] of [
    ["Which week covers MCP?", ["MCP"]],
    ["What week teaches pytest?", ["pytest"]],
    ["Does Alumnx teach Python and pytest?", ["Python", "pytest"]],
    ["Which week covers Rust?", ["Rust"]],
  ] as const) {
    let topics: string[] = []
    await learningTurn(learningRequest(text, true)!, {
      ...context,
      text,
      learning,
      lessons: async (skills) => {
        topics = skills
        return {
          reply: "Check",
          clarification: null,
          knowledgeStatus: "missing",
          citations: [],
          evidence: [],
        }
      },
    })
    expect(topics.sort()).toEqual([...expected].sort())
  }
})

test("curriculum follow-ups don't turn unlisted topics into job evidence", async () => {
  const text = "And MCP and pytest?"
  const result = await learningTurn(learningRequest(text, true)!, {
    ...context,
    text,
    cards: ["7896e8d9"],
    lessons: async (skills) => ({
      reply: skills.join(", "),
      clarification: null,
      knowledgeStatus: "missing",
      citations: [],
      evidence: [],
    }),
  })
  expect(result?.reply).toContain("MCP, pytest")
  expect(result?.gapReport?.gaps).toEqual([])
})

test("five equally mentioned gaps share one count and keep an actionable, optional lesson follow-up", async () => {
  const text = "Which skill should I learn first and why?"
  const skills = ["LangGraph", "MCP", "pytest", "SQL", "Redis"]
  const loadSource = async () => ({
    ...source,
    jobs: [...source.jobs, ...source.snapshot!.remaining]
      .filter((job) => context.cards.includes(job.id))
      .map((job) => ({ ...job, skills: ["Python", ...skills] })),
    snapshot: { ...source.snapshot!, remaining: [] },
  })
  const tied = await learningTurn(learningRequest(text, false)!, {
    ...context,
    text,
    loadSource,
  })
  expect(tied?.learning?.focus).toEqual(skills)
  for (const skill of skills) expect(tied?.reply).toContain(skill)
  expect(tied?.reply).toMatch(/tied/i)
  expect(tied?.reply).toContain("2 of 2 selected jobs")
  expect(tied?.reply?.match(/0 required, 2 mentioned/g)).toHaveLength(1)
  expect(tied?.reply).toMatch(/pick one.*demonstrate/i)
  expect(tied?.reply).not.toMatch(/start with|week \d/i)
  const followUp = tied?.reply.match(/“([^”]+)”/)?.[1] ?? ""
  const request = learningRequest(followUp, true)
  expect(request?.kind).toBe("lessons")
  const next = await learningTurn(request!, {
    ...context,
    text: followUp,
    loadSource,
    learning: tied?.learning,
    lessons: async (focus) => {
      expect(focus).toEqual(skills)
      return {
        knowledgeStatus: "missing", clarification: null, evidence: [], citations: [],
        reply: "No documented lesson.",
      }
    },
  })
  expect(next?.reply).toBe("No documented lesson.")
  expect(next?.gapReport?.gaps.map((g) => g.skill)).toEqual(skills)
})
