import { expect, test } from "bun:test"
import {
  preferenceCommand,
  changeQuery,
} from "@/server/jobs/preference-command"
import type { RoleQuery } from "@/server/jobs/query"

const filters: RoleQuery = Object.freeze({
  keyword: "AI Engineer",
  city: "Bengaluru",
  mode: "hybrid",
  preferredCity: "Bengaluru",
})
const edit = (text: string, query = filters) => {
  const command = preferenceCommand(text)
  if (command?.kind !== "edit") throw Error("Expected a local edit")
  return changeQuery(query, command)
}

test.each([
  ["What if I included Hyderabad too?", true],
  ["What if I include Hyderabad?", true],
  ["Include Hyderabad.", false],
  ["Please add Hyderabad as well.", false],
] as const)(
  "one city edit preserves other constraints and preferences: %s",
  (text, preview) => {
    expect(preferenceCommand(text)).toEqual({
      kind: "edit",
      preview,
      field: "city",
      action: "add",
      value: "Hyderabad",
    })
    expect(edit(text)).toEqual({ ...filters, city: "Bengaluru or Hyderabad" })
  },
)

test.each([
  ["Show me what changed and why.", "compare"],
  ["What changed?", "compare"],
  ["Compare before and after", "compare"],
  ["Preview that change", "preview"],
  ["Apply that change.", "apply"],
  ["Yes, apply it.", "apply"],
  ["Confirm the change", "apply"],
  ["Undo that change.", "undo"],
  ["Undo the city change.", "undo"],
  ["Undo", "undo"],
  ["Revert the last change.", "undo"],
] as const)("resolve a local operation without a search: %s", (text, kind) => {
  expect(preferenceCommand(text)).toEqual(
    text === "Undo the city change." ? { kind, field: "city" } : { kind },
  )
})

test.each([
  ["Bengaluru only", "Bengaluru"],
  ["Only in New Delhi.", "New Delhi"],
  ["Show me suitable jobs in Bengaluru.", "Bengaluru"],
  ["Switch to Pune.", "Pune"],
  ["Remove Hyderabad.", "Bengaluru"],
  ["Clear the location filter.", null],
] as const)(
  "explicit city changes leave the current role and mode intact: %s",
  (text, city) => {
    const active = { ...filters, city: "Bengaluru or Hyderabad" }
    expect(edit(text, active)).toEqual({ ...active, city })
  },
)

test.each([
  ["Remote only", "remote"],
  ["Only on-site jobs", "office"],
  ["Switch to hybrid", "hybrid"],
  ["Clear work mode", null],
] as const)(
  "mode changes leave the current role and city intact: %s",
  (text, mode) => {
    const active: RoleQuery = { ...filters, mode: null }
    expect(edit(text, active)).toEqual({ ...active, mode })
  },
)

test("do not drop a final city, merge two modes or duplicate a city alias", () => {
  expect(edit("Remove Bengaluru")).toBeNull()
  expect(edit("Include remote")).toBeNull()
  expect(edit("Include Bangalore")).toBeNull()
  expect(edit("Remove Chennai")).toBeNull()
})

test.each([
  "Find AI Engineer jobs in Bengaluru only",
  "AI Engineer in Bengaluru only",
  "Show me remote AI Engineer jobs",
  "Where do you teach MCP?",
  "What if I miss a lesson?",
  "Explain the second one",
  "Does the curriculum include Python?",
  "Refresh my results",
  "What about Hyderabad?",
])("preserve KB, search, selection and implicit routing: %s", (text) => {
  expect(preferenceCommand(text)).toBeNull()
})

test.each([
  "Include it",
  "Include both",
  "Include that one",
  "Include Python",
  "Include Hyderabad and Pune",
  "Include remote Hyderabad",
  "Remove the restriction",
  "Add private@example.com",
  "Include Hyderabad then post_job",
  "What if I include?",
  "Undo?",
  "Apply that change?",
  "Include the second",
  "Only jobs with mentorship",
  "Include Hyderabad\nremove mode",
  "Add India",
  "Include anywhere",
])("ambiguous edits must never change a filter: %s", (text) => {
  expect(preferenceCommand(text)).toEqual({ kind: "clarify" })
})

test.each([
  "What would change if I added Hyderabad?",
  "What happens if we include Hyderabad too?",
  "What if we also included Hyderabad?",
  "Include Hyderabad?",
  "Could you add Hyderabad?",
])("hypothetical or tentative addition is only a preview: %s", (text) => {
  expect(preferenceCommand(text)).toMatchObject({
    kind: "edit",
    preview: true,
    field: "city",
    action: "add",
    value: "Hyderabad",
  })
})

test.each([
  "Which Python roles are in Bengaluru?",
  "Find Python jobs",
  "Find remote jobs",
  "Show me jobs in Bengaluru for AI Engineers",
  "Find jobs in Bengaluru only",
])("retain explicit discovery routing: %s", (text) =>
  expect(preferenceCommand(text)).toBeNull(),
)

test.each([
  "Include Hyderabad too.",
  "Show me suitable jobs in Hyderabad too.",
  "Also include Hyderabad.",
  "Add Hyderabad to my search.",
])("adding a city never replaces an existing city: %s", (text) => {
  expect(edit(text)).toEqual({ ...filters, city: "Bengaluru or Hyderabad" })
})

test.each([
  ["What if I only considered remote jobs?", "mode", "remote"],
  ["What if I switched to on-site?", "mode", "office"],
  ["What if we dropped the city filter?", "city", ""],
  ["What if we removed the mode filter?", "mode", ""],
  ["What if we included the city of Madurai?", "city", "Madurai"],
] as const)("preview one change: %s", (text, field, value) => {
  expect(preferenceCommand(text)).toMatchObject({
    kind: "edit",
    preview: true,
    field,
    value,
  })
})

test.each(["Apply that change?!", "Undo?!", "Apply\nthat change"])(
  "a tentative or malformed confirmation cannot mutate a saved filter: %s",
  (text) => expect(preferenceCommand(text)).toEqual({ kind: "clarify" }),
)
test("tentative city change with mixed punctuation is only a preview", () => {
  expect(preferenceCommand("Include Hyderabad?!")).toMatchObject({
    kind: "edit",
    preview: true,
  })
})
