import { writeFileSync } from "node:fs"
import { beats, type Scene } from "#film/story"
import { schedule, time } from "#film/clock"
const lengths: number[] = await Bun.file(import.meta.dir + "/seconds.json").json()

// Hand-aligned phrase starts, in seconds from the start of each Phonon take.
const splits: Record<Scene, [number, string][]> = {
  hook: [[3.04, "Why would"]],
  intro: [[2.23,"to find"]],
  profile: [[2.79, "Tapping"]],
  dates: [[2.32, "Counting"], [5.40, "instead of"]],
  search: [[1.98, "One uses"], [5.20, "If one"]],
  rank: [[2.78,"Hard constraints"],[4.71,"Only eligible"]],
  exclude: [[2.84,"Moving"]],
  pool: [[1.57,"Two need"]],
  preview: [[1.98,"Two of"],[4.04,"My saved"]],
  apply: [[2.22, "Let’s look"]],
  fit: [[2.72, "My résumé"], [4.47, "My three"]],
  catch: [[3.06, "My résumé"], [5.20, "I can check"]],
  skills: [[1.65, "Five skills"], [4.10, "For DataBeat"]],
  lessons: [[2.07, "The curriculum"], [4.12, "And MCP"]],
  source: [[1.87, "the server"]],
  missing: [[1.62, "The assistant"]],
  undo: [[1.95,"even after"],[4.02,"Eight"],[6.46,"or model"]],
  dashboard: [[2.68,"Sixteen"],[5.39,"Human votes"]],
  meter: [[3.22,"Estimated"],[5.52,"Just over"]],
  architecture: [[2.37, "The server"], [5.12, "Postgres"]],
  proof: [[2.31, "all thirty-one"], [5.16, "The three-card"]],
  end: [[1.76, "Change one"]],
}

const wrap = (phrase: string) => {
  if (phrase.length <= 42) return phrase
  const spaces = [...phrase.matchAll(/ /g)].map(match => match.index)
  const distance = (i: number) => Math.abs(i - phrase.length / 2)
  const i = spaces.sort((a, b) => distance(a) - distance(b))[0]
  return phrase.slice(0, i) + "\n" + phrase.slice(i + 1)
}
const shots = schedule(lengths)
const stamps = (v: number) => "00:" + time(v, true)
const script = ["# Alumnx Career Copilot", "English narration · 2 min 30 s · Ollama Phonon · Imogen"]
const titles: string[] = []
for (const [i, beat] of beats.entries()) {
  const { start, voice, seconds } = shots[i]
  if ("chapter" in beat) script.push("## " + beat.chapter)
  script.push("**" + time(start) + "** — " + beat.line)
  const marks = [[0, 0], ...splits[beat.id].map(([s, text]) => [s, beat.line.indexOf(text)]), [seconds, beat.line.length]]
  for (let j = 0; j < marks.length - 1; j++) {
    const [s, at] = marks[j], [next, until] = marks[j + 1]
    const text = wrap(beat.line.slice(at, until).trim())
    if (until <= at || next - s < 1 || text.split("\n").some(line => line.length > 42))
      throw Error("Check caption for " + beat.id)
    titles.push([titles.length + 1, stamps(voice + s) + " --> " + stamps(voice + next - .02), text].join("\n"))
  }
}
writeFileSync(import.meta.dir + "/voiceover.md", script.join("\n\n") + "\n")
writeFileSync(import.meta.dir + "/english.srt", titles.join("\n\n") + "\n")
console.log(titles.length, "caption cues,", shots.length, "shots")
