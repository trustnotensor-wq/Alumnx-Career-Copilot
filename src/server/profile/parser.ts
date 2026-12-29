import { execFile } from "node:child_process"
import { join } from "node:path"

export class ParserError extends Error {
  readonly status: 413 | 415 | 422 | 429
  constructor(status: ParserError["status"] = 422) {
    super(
      {
        413: "Choose a file up to 5 MiB.",
        415: "Choose a PDF, DOC or DOCX file.",
        422: "Try an unlocked, readable résumé with at most 20 pages.",
        429: "Both readers are busy. Try again shortly.",
      }[status],
    )
    this.status = status
  }
}

const readIsolated = (bytes: Buffer, format: string, timeout: number) =>
  new Promise<string>((resolve, reject) => {
    const worker = join(process.cwd(), "src/server/profile/read-document.ts")
    const args = [
      "--permission",
      "--allow-fs-read=node_modules",
      `--allow-fs-read=${worker}`,
      "--max-old-space-size=128",
      worker,
      format,
    ]
    const child = execFile(
      // Hosted functions may omit Node from PATH. Bun tests still need
      // Node's permission model, so only they resolve the binary by name.
      process.versions.bun ? "node" : process.execPath,
      args,
      {
        timeout,
        maxBuffer: 400_000,
        killSignal: "SIGKILL",
        env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
      },
      (error, text) => {
        if (error || !text.trim()) reject(new ParserError())
        else resolve(text)
      },
    )
    child.stdin?.on("error", () => child.kill("SIGKILL"))
    child.stdin?.end(bytes)
  })

const formats = [
  { extension: "pdf", mime: "application/pdf", magic: Buffer.from("%PDF-") },
  {
    extension: "doc",
    mime: "application/msword",
    magic: Buffer.from("d0cf11e0a1b11ae1", "hex"),
  },
  {
    extension: "docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    magic: Buffer.from("504b0304", "hex"),
  },
]

let parsing = 0

export const parseResume = async (file: File, { timeoutMs = 5000 } = {}) => {
  if (file.size > 5 * 1024 * 1024) throw new ParserError(413)
  const format = formats.find((item) =>
    file.name.toLowerCase().endsWith("." + item.extension),
  )
  if (
    !format ||
    (file.type &&
      file.type !== format.mime &&
      file.type !== "application/octet-stream")
  )
    throw new ParserError(415)
  if (parsing >= 2) throw new ParserError(429)
  parsing++
  let bytes: Buffer | undefined
  try {
    bytes = Buffer.from(await file.arrayBuffer())
    if (!bytes.subarray(0, format.magic.length).equals(format.magic))
      throw new ParserError(415)
    const timeout =
      Number.isInteger(timeoutMs) && timeoutMs > 0
        ? Math.min(timeoutMs, 5000)
        : 5000
    return await readIsolated(bytes, format.extension, timeout)
  } finally {
    bytes?.fill(0)
    parsing--
  }
}
