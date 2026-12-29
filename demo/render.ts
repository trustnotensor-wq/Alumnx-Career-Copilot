import { mkdirSync, renameSync, writeFileSync } from "node:fs"
import { beats } from "#film/story"
import { shots } from "#film/motion"
import { duration, fps } from "#film/clock"
import { width, height } from "#film/stage"
import { draw } from "#film/movie"
import { temp } from "#film/voice"

const sample = process.argv.includes("--sample")
const span = sample ? 10 : duration
mkdirSync(temp, { recursive: true })
const chapters = beats.flatMap((beat, i) =>
  "chapter" in beat && shots[i].start < span ? [{ title: beat.chapter, start: shots[i].start }] : [])
const metadata = temp + "/chapters.ffmeta"
const sections = chapters.map(({ start, title }, i) => [
  "[CHAPTER]", "TIMEBASE=1/1000", "START=" + Math.round(start * 1000),
  "END=" + Math.round((chapters[i + 1]?.start ?? span) * 1000), "title=" + title,
].join("\n"))
writeFileSync(metadata, [";FFMETADATA1", ...sections].join("\n") + "\n")

const output = sample ? temp + "/sample.mp4" : import.meta.dir + "/Alumnx-Career-Copilot.mp4"
const staging = temp + "/encoding.mp4"
const proc = Bun.spawn(["rtk", "proxy", "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
  "-f", "rawvideo", "-pix_fmt", "rgba", "-s", width + "x" + height, "-r", String(fps), "-i", "pipe:0",
  "-i", import.meta.dir + "/narration.m4a", "-f", "ffmetadata", "-i", metadata,
  "-map", "0:v:0", "-map", "1:a:0", "-map_chapters", "2", "-t", String(span),
  "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-color_primaries", "bt709",
  "-color_trc", "bt709", "-colorspace", "bt709", "-c:v", "libx264", "-crf", "18", "-preset", "fast",
  "-threads", "6", "-g", "60", "-c:a", "copy", "-movflags", "+faststart", "-metadata:s:a:0", "language=eng",
  "-metadata", "title=Alumnx Career Copilot | From résumé to shortlist",
  "-metadata", "comment=Edited product walkthrough · GSAP · English narration by Ollama Phonon (Imogen)",
  staging], { stdin: "pipe", stdout: "ignore", stderr: "inherit" })
try {
  for (let f = 0; f < span * fps; f++) {
    const canvas = draw(f / fps)
    proc.stdin.write(canvas.data())
    await proc.stdin.flush()
    if ((f + 1) % (fps * 10) === 0) console.log((f + 1) / fps + " / " + span + " s")
  }
} finally {
  await proc.stdin.end()
}
if (await proc.exited) throw Error("Encoding failed")
renameSync(staging, output)
console.log("Wrote", output)
