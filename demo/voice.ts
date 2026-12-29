import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs"
import { createHash } from "node:crypto"
import { beats, spoken, type Beat } from "#film/story"

export const temp = import.meta.dir + "/.local"
export const rate = 24_000
export const narrator = "Imogen"
const options = (beat: Beat) => ({
  model: "phonon:latest", voice: narrator, input: spoken(beat.line), response_format: "pcm",
})
const file = (beat: Beat) => {
  const key = createHash("sha256").update(JSON.stringify(options(beat))).digest("hex").slice(0, 12)
  return temp + "/" + beat.id + "-" + key + ".pcm"
}
export const samples = (beat: Beat) => new Int16Array(readFileSync(file(beat)).buffer.slice(0))

const speak = async (beat: Beat) => {
  const path = file(beat)
  if (!existsSync(path)) {
    const response = await fetch("http://127.0.0.1:11434/v1/audio/speech", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(options(beat)), redirect: "error", signal: AbortSignal.timeout(90_000),
    })
    if (!response.ok || !response.headers.get("content-type")?.includes("audio/pcm"))
      throw Error("Local Phonon speech failed for " + beat.id)
    const data = new Int16Array(await response.arrayBuffer())
    if (data.length < 2 * rate || data.length > 18 * rate || !data.some(v => Math.abs(v) > 3_000))
      throw Error("Check Phonon take " + beat.id)
    writeFileSync(path, data)
  }
  const seconds = samples(beat).length / rate
  console.log(beat.id, seconds.toFixed(2), "s")
  return seconds
}

if (import.meta.main) {
  mkdirSync(temp, { recursive: true })
  const ids = process.argv.slice(2)
  let duration = 0
  for (const beat of beats) if (!ids.length || ids.includes(beat.id)) duration += await speak(beat)
  if (!duration) throw Error("No matching scenes")
  console.log("Total voice", duration.toFixed(2))
}
