import { expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { cpSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import type { NextConfig } from "next"

const config: NextConfig = (await import(pathToFileURL(resolve("next.config.ts")).href)).default
const entry = pathToFileURL(resolve("src/server/profile/parser.ts")).href
const fixtures = resolve("tests/fixtures/resume")

// Simulate a relocated Node function. Only explicitly traced resources are
// available to the isolated reader. Neither PATH nor repository node_modules
// can rescue an omitted worker dependency.
test("both upload routes ship everything the isolated reader needs", () => {
  const routes = ["/api/threads/[[...path]]", "/api/v1/[operation]"]
  const entries = routes.map(route =>
    Object.entries(config.outputFileTracingIncludes ?? {})
      .filter(([key]) => new Bun.Glob(key).match(route))
      .flatMap(([, patterns]) => patterns),
  )
  expect(entries[0].length).toBeGreaterThan(0)
  expect(entries[1]).toEqual(entries[0])
  const cwd = mkdtempSync(join(tmpdir(), "isolated-reader-"))
  try {
    for (const pattern of entries[0]) {
      for (const file of new Bun.Glob(pattern).scanSync({ onlyFiles: true }))
        cpSync(file, join(cwd, file))
    }
    const result = execFileSync(Bun.which("node")!, ["--input-type=module", "-e", `
      import { readFileSync } from "node:fs"
      import { parseResume } from ${JSON.stringify(entry)}
      for (const format of ["pdf", "doc", "docx"]) {
        const bytes = readFileSync(${JSON.stringify(fixtures)} + "/candidate." + format)
        const text = await parseResume(new File([bytes], "resume." + format))
        if (text.includes("Skills: Python, SQL, TypeScript")) console.log(format)
      }
    `], { cwd, env: { PATH: "", NODE_ENV: "production" }, encoding: "utf8", timeout: 10000 })
    expect(result.trim().split("\n")).toEqual(["pdf", "doc", "docx"])
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}, 12000)
