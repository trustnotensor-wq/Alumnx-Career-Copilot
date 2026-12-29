import { expect, test } from "bun:test"
import { shortlist } from "@/server/jobs/shortlist"
import { extractResume } from "@/server/profile/extract"
import { preferenceTurn, type Preferences } from "@/server/jobs/preferences"
import { preferenceCommand } from "@/server/jobs/preference-command"

const sample = await Bun.file(
  "specs/implementation-plan/alumnx-career-copilot/two-cities.json",
).json()
const profile = { ...extractResume(sample.candidate.resumeText), revision: 1 }
const original = await shortlist(
  async (method) =>
    sample.observedResponses.find(
      (x: { method: string }) => x.method === method,
    ).text,
  sample.conversation[0].user,
  Date.now() + 5000,
  null,
  profile,
)
const initial: Preferences = {
  snapshotId: "search",
  revision: 1,
  confirmed: original.jobSearch!.query,
  selectedId: "4840f21c",
}
const run = (text: string, state: Preferences) =>
  preferenceTurn(preferenceCommand(text)!, state, original, profile)
test("preview and comparison are reversible without mutating the archived pool or selected job", () => {
  const source = JSON.stringify(original)
  const preview = run("What if I include Hyderabad?", initial)
  expect(preview.preferences?.confirmed.city).toBe("Bengaluru")
  expect(preview.preferences?.proposed?.city).toBe("Bengaluru or Hyderabad")
  expect(preview.cards).toEqual(["7896e8d9", "4840f21c"])
  expect(preview.comparison?.blocked.join(" ")).toContain("7+ yrs")
  const review = run("Show me what changed and why.", preview.preferences!)
  expect(review.comparison).toEqual(preview.comparison)
  const confirmed = run("Apply that change.", review.preferences!)
  expect(confirmed.preferences?.confirmed.city).toBe("Bengaluru or Hyderabad")
  expect(confirmed.preferences?.proposed).toBeUndefined()
  const restored = run("Undo that change.", confirmed.preferences!)
  expect(restored.preferences).toMatchObject(initial)
  expect(restored.cards).toEqual(["4840f21c"])
  expect(restored.comparison?.removed[0]).toContain("DataBeat")
  expect(run("Undo", restored.preferences!).intent).toBe("clarify")
  expect(JSON.stringify(original)).toBe(source)
})

test("repeating the same filter preserves the prior undo target", () => {
  const applied = run("Include Hyderabad", initial)
  const narrowed = run("Hyderabad only", applied.preferences!)
  const repeat = run("Hyderabad only", narrowed.preferences!)
  expect(repeat.preferences?.undo?.city).toEqual("Bengaluru or Hyderabad")
  expect(repeat.reply).toMatch(/unchanged/i)
})

test("undo during a preview discards the proposal and preserves the previous committed change", () => {
  const narrowed = run("Hyderabad only", initial)
  const preview = run("What if I include Bengaluru?", narrowed.preferences!)
  const cancel = run("Undo", preview.preferences!)
  expect(cancel.preferences?.proposed).toBeUndefined()
  expect(cancel.preferences?.confirmed.city).toBe("Hyderabad")
  expect(run("Apply that change", cancel.preferences!).intent).toBe("clarify")
  expect(run("Undo", cancel.preferences!).cards).toEqual(["4840f21c"])
})

test("a city confirmation cannot apply a pending mode change", () => {
  const preview = run("What if I switched to remote?", initial)
  expect(preview.preferences?.proposed?.mode).toBe("remote")
  expect(run("Apply the city change", preview.preferences!).intent).toBe(
    "clarify",
  )
  const applied = run("Apply that change", preview.preferences!)
  expect(run("Undo the city change", applied.preferences!).intent).toBe(
    "clarify",
  )
})
