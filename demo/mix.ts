import { writeFileSync } from "node:fs"
import { beats } from "#film/story"
import { rate, samples, temp } from "#film/voice"
import { duration, schedule } from "#film/clock"

const takes = beats.map(beat => {
  const pcm = samples(beat)
  const tail = Math.round(0.32 * rate)
  // Trim only quiet padding. Never fit a long take by cutting off spoken words.
  return pcm.subarray(-tail).some(v => Math.abs(v) > 100) ? pcm : pcm.subarray(0, -tail)
})
const lengths = takes.map(pcm => pcm.length / rate)
const track = new Float32Array(rate * duration)
for (const [i, shot] of schedule(lengths).entries()) {
  const pcm = takes[i]
  const offset = Math.round(shot.voice * rate)
  const rms = Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length)
  // Equalize the short takes before mastering. Ten-millisecond ramps avoid splice clicks.
  const gain = 0.08 / rms
  if (offset + pcm.length > shot.end * rate) throw Error(shot.id + " overruns its shot")
  for (let j = 0; j < pcm.length; j++) {
    const envelope = Math.min(1, j / 240, (pcm.length - 1 - j) / 240)
    track[offset + j] = pcm[j] * gain * envelope
  }
}

const raw = temp + "/session.f32"
writeFileSync(raw, track)
const transcode = (filters: string, output: string[]) => {
  const run = Bun.spawnSync(["rtk", "proxy", "ffmpeg", "-nostdin", "-hide_banner", "-y",
    "-f", "f32le", "-ar", String(rate), "-ac", "1", "-i", raw, "-af", filters, ...output])
  const log = run.stderr.toString()
  if (run.exitCode) throw Error(log)
  return log
}
const base = "highpass=f=65,loudnorm=I=-16:TP=-2:LRA=7"
const analysis = transcode(base + ":print_format=json", ["-f", "null", "-"])
const level = JSON.parse(analysis.slice(analysis.lastIndexOf("{"), analysis.lastIndexOf("}") + 1))
const filter = base + ":linear=true:measured_I=" + level.input_i + ":measured_TP=" + level.input_tp
  + ":measured_LRA=" + level.input_lra + ":measured_thresh=" + level.input_thresh + ":offset=" + level.target_offset
transcode(filter, ["-t", String(duration), "-ar", "48000", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
  "-metadata", "title=Alumnx Career Copilot | Narration", "-metadata", "artist=Ollama Phonon · Imogen",
  import.meta.dir + "/narration.m4a"])
writeFileSync(import.meta.dir + "/seconds.json", JSON.stringify(lengths) + "\n")
console.log(takes.length, "takes mixed into", duration, "seconds")
