// Private subprocess. Only a bounded text response may leave via stdout.
import { readFileSync } from "node:fs"

// Keep library warnings out of the text channel, even on image-only PDFs.
console.log = console.warn = console.error = () => undefined

const readPdf = async (bytes: Buffer) => {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs")
  const task = getDocument({
    data: new Uint8Array(bytes),
    stopAtErrors: true,
    verbosity: 0,
    useWasm: false,
  })
  const pdf = await task.promise
  if (pdf.numPages > 20) throw Error()
  let text = ""
  for (let page = 1; page <= pdf.numPages; page++) {
    const source = await pdf.getPage(page)
    const { items } = await source.getTextContent()
    for (const item of items) {
      if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "")
      if (text.length > 100_000) throw Error()
    }
    text += "\n"
    source.cleanup()
  }
  return text
}

// The public Word API flattens page breaks to newlines. Inspect original
// text pieces before that conversion and reject encrypted FIB headers.
const readDoc = async (bytes: Buffer) => {
  const { createRequire } = await import("node:module")
  const require = createRequire(import.meta.url)
  const Reader = require("word-extractor/lib/buffer-reader")
  const Word = require("word-extractor/lib/word-ole-extractor")
  class CheckedDoc extends Word {
    extractWordDocument(document: unknown, header: Buffer) {
      if (header.readUInt16LE(10) & 0x8100) throw Error()
      return super.extractWordDocument(document, header)
    }
  }
  const word = new CheckedDoc()
  const document = await word.extract(new Reader(bytes))
  let pages = 1
  for (const piece of word._pieces) {
    pages += piece.text.split("\f").length - 1
    if (pages > 20) throw Error()
  }
  return document.getBody() as string
}

const readWordParts = async (bytes: Buffer) => {
  const { fromBufferPromise } = await import("yauzl")
  const { crc32 } = await import("node:zlib")
  const zip = await fromBufferPromise(bytes)
  const parts = new Map<string, string>()
  if (zip.entryCount > 512) throw Error()
  let remaining = 16 * 1024 * 1024
  for await (const entry of zip.eachEntry()) {
    remaining -= entry.uncompressedSize
    if (remaining < 0 || entry.isEncrypted()) throw Error()
    if (
      ![
        "word/document.xml",
        "docProps/app.xml",
        "[Content_Types].xml",
      ].includes(entry.fileName)
    )
      continue
    if (parts.has(entry.fileName)) throw Error()
    const stream = await zip.openReadStreamPromise(entry)
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of stream) {
      size += chunk.length
      if (size > entry.uncompressedSize) throw Error()
      chunks.push(chunk)
    }
    const content = Buffer.concat(chunks)
    if (crc32(content) !== entry.crc32) throw Error()
    parts.set(
      entry.fileName,
      new TextDecoder("utf-8", { fatal: true }).decode(content),
    )
  }
  const xml = parts.get("word/document.xml")
  if (
    !xml ||
    !parts
      .get("[Content_Types].xml")
      ?.includes("wordprocessingml.document.main+xml")
  )
    throw Error()
  return { xml, properties: parts.get("docProps/app.xml") }
}

const readDocx = async (bytes: Buffer) => {
  const { xml, properties } = await readWordParts(bytes)
  const { SaxesParser } = await import("saxes")
  if (properties) {
    let counting = false
    const metadata = new SaxesParser({ xmlns: true })
    metadata.on("doctype", () => {
      throw Error()
    })
    metadata.on("opentag", (tag) => {
      counting = tag.local === "Pages"
    })
    metadata.on("text", (value) => {
      if (counting && Number(value) > 20) throw Error()
    })
    metadata.on("closetag", () => {
      counting = false
    })
    metadata.write(properties).close()
  }
  const parser = new SaxesParser({ xmlns: true })
  let text = "",
    reading = false,
    pages = 1,
    rendered = 1
  parser.on("doctype", () => {
    throw Error()
  })
  parser.on("opentag", (tag) => {
    reading = tag.local === "t"
    if (tag.local === "br" || tag.local === "tab") text += "\n"
    if (tag.local === "lastRenderedPageBreak") rendered++
    const attribute = (name: string) =>
      Object.values(tag.attributes).find((a) => a.local === name)?.value
    if (
      tag.local === "pageBreakBefore" &&
      !["0", "false", "off"].includes(attribute("val") ?? "")
    )
      pages++
    if (tag.local === "br" && attribute("type") === "page") pages++
    if (Math.max(pages, rendered) > 20) throw Error()
  })
  parser.on("text", (chunk) => {
    if (reading) text += chunk
  })
  parser.on("closetag", (tag) => {
    if (tag.local === "p") text += "\n"
    reading = false
  })
  parser.write(xml).close()
  return text
}

try {
  const bytes = readFileSync(0)
  const read = { pdf: readPdf, doc: readDoc, docx: readDocx }[process.argv[2]]
  if (!read) throw Error()
  const text = await read(bytes)
  if (text.length > 100_000) throw Error()
  process.stdout.write(text.trim())
} catch {
  process.exitCode = 1
}
