import { beats, type Scene } from "#film/story"

export const fps = 30
export const duration = 150
export type Shot = { id: Scene, start: number, end: number, voice: number, seconds: number }

export const schedule = (lengths: number[]): Shot[] => {
  const hold = 2
  const extra = duration - hold - lengths.reduce((a, b) => a + b, 0)
  if (lengths.length !== beats.length || extra < beats.length * 0.28)
    throw Error("Voice takes leave too little space for transitions")
  let frame = 0
  return beats.map(({ id }, i) => {
    const start = frame / fps
    frame += Math.round(fps * (lengths[i] + extra / beats.length))
    const end = i === beats.length - 1 ? duration : frame / fps
    return { id, start, end, voice: start + (i ? 0.18 : 0.32), seconds: lengths[i] }
  })
}

export const time = (s: number, millis = false) => {
  const ms = Math.round(s * 1000)
  const digits = (v: number, n = 2) => String(Math.floor(v)).padStart(n, "0")
  return digits(ms / 60_000) + ":" + digits(ms / 1000 % 60) + (millis ? "," + digits(ms % 1000, 3) : "")
}
