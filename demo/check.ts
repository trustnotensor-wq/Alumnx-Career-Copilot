import assert from "node:assert/strict"
import jsQR from "jsqr"
import { duration, fps, schedule, time } from "#film/clock"
import { beats } from "#film/story"

const file = (name: string) => import.meta.dir + "/" + name
const movie = file("Alumnx-Career-Copilot.mp4")
const run = (tool: string, ...args: string[]) => {
  const result = Bun.spawnSync(["rtk", "proxy", tool, "-v", "error", ...args])
  assert.equal(result.exitCode, 0, result.stderr.toString())
  return result.stdout
}
const shots = schedule(await Bun.file(file("seconds.json")).json())
const script = await Bun.file(file("voiceover.md")).text()
const cues = (await Bun.file(file("english.srt")).text()).trim().split("\n\n")
const stamp = (s: string) => {
  const [h, m, sec, ms] = s.split(/[:,]/).map(Number)
  return h * 3600 + m * 60 + sec + ms / 1000
}
let last = 0
const phrases = cues.map((cue, i) => {
  const [number, times, ...text] = cue.split("\n")
  assert.equal(Number(number), i + 1)
  const [start, end] = times.split(" --> ").map(stamp)
  assert(start >= last && start < end && end <= duration, times)
  assert(text.length <= 2 && text.every(line => line.length <= 42))
  last = end
  return text.join(" ")
})
assert.equal(phrases.join(" "), beats.map(b => b.line).join(" "))
for (const [i, beat] of beats.entries())
  assert(script.includes("**" + time(shots[i].start) + "** — " + beat.line), beat.id)

const { streams, chapters } = JSON.parse(run("ffprobe", "-show_streams", "-show_chapters",
  "-of", "json", movie).toString())
const [video, audio] = streams
assert.equal(video.codec_name, "h264")
assert.equal(video.pix_fmt, "yuv420p")
assert.deepEqual([video.width, video.height, video.r_frame_rate], [1920, 1080, fps + "/1"])
assert.equal(Number(video.nb_frames), duration * fps)
assert.equal(audio.codec_name, "aac")
assert.equal(Number(audio.sample_rate), 48000)
for (const stream of [audio, video]) assert.equal(Number(stream.duration), duration)
const expected = beats.flatMap((b, i) => "chapter" in b ? [{ name: b.chapter, at: shots[i].start }] : [])
assert.equal(chapters.length, expected.length)
for (const [i, { name, at }] of expected.entries()) {
  assert.equal(chapters[i].tags.title, name)
  assert(Math.abs(Number(chapters[i].start_time) - at) < .001, "Stale chapter " + name)
}
const soundtrack = (path: string) => run("ffmpeg", "-i", path, "-map", "0:a:0",
  "-c:a", "copy", "-f", "hash", "-hash", "sha256", "-").toString()
assert.equal(soundtrack(movie), soundtrack(file("narration.m4a")), "Stale narration")
const frame = run("ffmpeg", "-ss", String(duration - 3), "-i", movie, "-vf", "scale=640:360",
  "-frames:v", "1", "-pix_fmt", "rgba", "-f", "rawvideo", "-")
assert.equal(jsQR(new Uint8ClampedArray(frame), 640, 360)?.data, "https://alumnx-career-copilot.vercel.app/")
run("ffmpeg", "-xerror", "-i", movie, "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-")
console.log(video.nb_frames, "frames decoded,", chapters.length, "chapters,", cues.length,
  "captions, script, audio and QR verified")
