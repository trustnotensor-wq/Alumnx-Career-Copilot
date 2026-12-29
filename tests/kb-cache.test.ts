import { expect, mock, test } from "bun:test"
import { createSectionCache } from "@/server/knowledge/cache"

const row = (id: string, body = "Week 2 · LangGraph") => ({
  id,
  heading: "3.1 AI FDE Accelerator",
  week: 2,
  program: "AI FDE Accelerator",
  body,
})

test("only public fields survive cold loads and shared reads, scoped by document and revision", async () => {
  const load = mock(async (_revision: string, id: string) => ({
    ...row(id),
    prompt: "private",
    owner: "secret",
  }))
  const cache = createSectionCache(load)
  const first = cache.open("guide", "rev1")
  const section = await first("134")
  expect(section).toEqual(row("134"))
  section.body = "personalized"
  expect(await first("134")).toEqual(row("134"))
  expect(load).toHaveBeenCalledTimes(1)
  await cache.open("other", "rev1")("134")
  await cache.open("guide", "rev2")("134")
  await first("134")
  expect(load).toHaveBeenCalledTimes(4)
})

test("256 entries, least recently used first", async () => {
  const load = mock(async (_revision: string, id: string) => row(id))
  const read = createSectionCache(load).open("guide", "v1")
  for (let i = 0; i < 256; i++) await read(String(i))
  await read("0")
  await read("256")
  await read("0")
  expect(load).toHaveBeenCalledTimes(257)
  await read("1")
  expect(load).toHaveBeenCalledTimes(258)
})

test("16 MiB ceiling counts encoded bytes and bypasses oversized rows", async () => {
  const load = mock(async (_revision: string, id: string) =>
    row(id, "₹".repeat(id === "large" ? 5600000 : 2900000)),
  )
  const read = createSectionCache(load).open("guide", "v1")
  await read("a")
  await read("b")
  await read("a")
  expect(load).toHaveBeenCalledTimes(3)
  await read("large")
  await read("large")
  await read("a")
  expect(load).toHaveBeenCalledTimes(5)
})
