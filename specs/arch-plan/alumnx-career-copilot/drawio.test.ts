import { test, expect } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = import.meta.dir
const run = (path: string, ...flags: string[]) =>
  Bun.spawnSync([process.execPath, join(dir, 'drawio.ts'), path, ...flags])
const read = (path: string) => Bun.file(path).text()

test('Bun CLI retains the saved workbook and adds exactly two capacity views', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'alumnx-scale-'))
  try {
    const output = join(tmp, 'scaled.drawio')
    expect(run(output).exitCode).toBe(0)
    const saved = await read(join(dir, 'Alumnx-Career-Copilot.drawio'))
    const scaled = await read(output)
    expect(scaled).toBe(await read(join(dir, 'Alumnx-Scalability.drawio')))
    const diagrams = (xml: string) => xml.match(/<diagram\s[\s\S]*?<\/diagram>/g) ?? []
    expect(diagrams(scaled).slice(0, -2)).toEqual(diagrams(saved))
    expect(diagrams(scaled)).toHaveLength(diagrams(saved).length + 2)
    expect(scaled).toContain('pages="' + diagrams(scaled).length + '"')
    expect(diagrams(scaled).at(-2)).toContain('eight active turns')
    expect(diagrams(scaled).at(-1)).toContain('594 valid replies')
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})

test('Bun CLI creates one editable atlas from all 18 SVGs', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'alumnx-drawio-'))
  try {
    const output = join(tmp, 'proof.drawio')
    expect(run(output, '--atlas').exitCode).toBe(0)
    const xml = await read(output)
    expect(xml).toContain('pages="18"')
    const tabs = [...xml.matchAll(/<diagram id="([^"]+)"[^>]*>([\s\S]*?)<\/diagram>/g)]
    expect(tabs).toHaveLength(18)
    const inputs = (await Array.fromAsync(new Bun.Glob('*.svg').scan(join(dir, 'diagrams')))).sort()
    expect(inputs).toHaveLength(18)
    expect(xml.match(/shape=image;/g)).toHaveLength(102)
    expect(xml.match(/endArrow=open;/g)).toHaveLength(102)
    for (const [index, [, id, tab]] of tabs.entries()) {
      expect(id).toBe('alumnx-' + String(index + 1).padStart(2, '0'))
      const source = await read(join(dir, 'diagrams', inputs[index]))
      const labels = [...source.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1])
      const values = [...tab.matchAll(/value="([^"]*)" style="text;/g)].map((m) => m[1])
      expect(values).toEqual(labels)
      const ids = [...tab.matchAll(/<mxCell id="([^"]+)"/g)].map((m) => m[1])
      expect(new Set(ids).size).toBe(ids.length)
      for (const [, ref] of tab.matchAll(/(?:parent|source|target)="([^"]+)"/g))
        expect(ids).toContain(ref)
      for (const line of tab.split('\n').filter((s) => s.includes('endArrow=open;'))) {
        expect(line).toContain('source="')
        expect(line).toContain('target="')
      }
      for (const [, joint] of tab.matchAll(/id="([^"]+-joint-[^"]+)"/g)) {
        const ends = [...tab.matchAll(/(?:source|target)="([^"]+)"/g)]
        expect(ends.filter((m) => m[1] === joint).length).toBeGreaterThanOrEqual(2)
      }
      for (const [, data] of tab.matchAll(/image=data:image\/svg\+xml,([^;]+);/g)) {
        expect(Buffer.from(data, 'base64').toString()).toContain('viewBox="0 0 24 24"')
      }
    }
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
})
