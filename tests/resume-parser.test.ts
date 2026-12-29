import { expect, test } from "bun:test"
import { parseResume } from "@/server/profile/parser"

const sample = async (extension: string) =>
  new File(
    [
      await Bun.file(
        `tests/fixtures/resume/candidate.${extension}`,
      ).arrayBuffer(),
    ],
    `candidate.${extension}`,
  )

test("reads a fictional PDF in source order", async () => {
  const text = await parseResume(await sample("pdf"))
  expect(text).toContain("Skills: Python, SQL, TypeScript")
  expect(text).toContain("Engineer Jan 2020 - Dec 2021")
  expect(text).toContain("Education: B.Tech in Computer Science")
})

test("reads an equivalent legacy Word résumé", async () => {
  expect(await parseResume(await sample("doc"))).toBe(
    await parseResume(await sample("pdf")),
  )
})

test("reads an equivalent DOCX résumé", async () => {
  expect(await parseResume(await sample("docx"))).toBe(
    await parseResume(await sample("pdf")),
  )
})

test("rejects excessive size, mismatched file types and corrupted documents safely", async () => {
  const pdf = await sample("pdf")
  const cases: [File, number][] = [
    [new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.doc"), 413],
    [new File([pdf], "private.doc"), 415],
    [new File([pdf], "private.pdf", { type: "application/msword" }), 415],
    [new File([pdf], "private.txt"), 415],
    [new File(["%PDF-1.7\nprivate@example.org"], "private.pdf"), 422],
  ]
  for (const [file, status] of cases) {
    await expect(parseResume(file)).rejects.toMatchObject({ status })
  }
})

test("rejects excess work immediately, then releases slots on success and failure", async () => {
  const pdf = await sample("pdf")
  const pair = Promise.allSettled([
    parseResume(pdf),
    parseResume(new File(["%PDF-broken"], "bad.pdf")),
  ])
  await expect(parseResume(pdf)).rejects.toMatchObject({ status: 429 })
  expect((await pair).map((result) => result.status)).toEqual([
    "fulfilled",
    "rejected",
  ])
  expect((await Promise.all([parseResume(pdf), parseResume(pdf)])).length).toBe(
    2,
  )
})

test("accepts a valid PDF at the exact limit and rejects oversized page counts", async () => {
  const pdf = await (await sample("pdf")).text()
  const padded = new File([pdf.padEnd(5 * 1024 * 1024)], "candidate.PDF")
  expect(await parseResume(padded)).toContain("Skills: Python")
  // Append a valid incremental update with 21 distinct page references.
  const page = pdf.match(/3 0 obj\n(.*)/)![1]
  const kids = Array.from({ length: 21 }, (_, i) => `${i + 6} 0 R`).join(" ")
  const pages = `2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count 21 >>\nendobj\n`
  let document = pdf + pages
  const offset = (n: number) => String(n).padStart(10, "0") + " 00000 n \n"
  let xref = "xref\n2 1\n" + offset(pdf.length) + "6 21\n"
  for (let n = 6; n <= 26; n++) {
    xref += offset(document.length)
    document += `${n} 0 obj\n${page}\nendobj\n`
  }
  const trailer = `trailer\n<< /Size 27 /Root 1 0 R /Prev ${pdf.indexOf("xref")} >>\nstartxref\n${document.length}\n%%EOF\n`
  const many = new File([document, xref, trailer], "long.pdf")
  await expect(parseResume(many)).rejects.toMatchObject({ status: 422 })
})

test("rejects ZIP expansion declared beyond 16 MiB before opening parts", async () => {
  const bytes = Buffer.from(await (await sample("docx")).arrayBuffer())
  const entry = bytes.indexOf("PK\x01\x02")
  bytes.writeUInt32LE(17 * 1024 * 1024, entry + 24)
  await expect(
    parseResume(new File([bytes], "huge.docx")),
  ).rejects.toMatchObject({ status: 422 })
})

test("rejects encrypted DOC flags and explicit page breaks beyond 20 pages", async () => {
  const doc = Buffer.from(await (await sample("doc")).arrayBuffer())
  const flags = doc.indexOf(Buffer.from("eca5", "hex")) + 10
  const locked = Buffer.from(doc)
  locked.writeUInt16LE(doc.readUInt16LE(flags) | 0x100, flags)
  await expect(
    parseResume(new File([locked], "encrypted.doc")),
  ).rejects.toMatchObject({ status: 422 })
  doc.write(
    "\f".repeat(20),
    doc.indexOf(Buffer.from("Avery", "utf16le")),
    "utf16le",
  )
  await expect(parseResume(new File([doc], "long.doc"))).rejects.toMatchObject({
    status: 422,
  })
})

test("a short deadline kills the reader and releases its slot", async () => {
  const pdf = await sample("pdf")
  await expect(parseResume(pdf, { timeoutMs: 1 })).rejects.toMatchObject({
    status: 422,
  })
  expect(await parseResume(pdf)).toContain("Skills: Python")
})

test("counts explicit DOCX page breaks under alternate XML namespace prefixes", async () => {
  const source = await Bun.file(
    "tests/fixtures/resume/excess-pages.docx",
  ).arrayBuffer()
  await expect(
    parseResume(new File([source], "many.docx")),
  ).rejects.toMatchObject({ status: 422 })
})
