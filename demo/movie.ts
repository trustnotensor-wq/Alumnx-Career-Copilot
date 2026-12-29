import { createCanvas } from "@napi-rs/canvas"
import type { Scene } from "#film/story"
import { motion, shots, type Motion } from "#film/motion"
import { stage, width, height } from "#film/stage"
import { backdrop, caption, transition } from "#film/frame"
import { cover } from "#film/cover"
import { profile } from "#film/profile"
import { engine } from "#film/engine"
import { compare } from "#film/compare"
import { learn } from "#film/learn"
import { architecture } from "#film/architecture"
import { results } from "#film/results"

const paint: Record<Scene, (m: Motion) => void> = {
  hook: cover, intro: cover, profile, dates: profile,
  search: engine, rank: engine, exclude: engine, pool: engine,
  preview: compare, apply: compare, fit: compare, catch: compare,
  skills: learn, lessons: learn, source: learn, missing: learn, undo: learn,
  dashboard: results, meter: results, architecture, proof: results, end: cover,
}
const previous = createCanvas(width, height)
let stored = -1
const still = (i: number, t: number) => {
  const m = motion(i, t)
  backdrop(m)
  paint[m.id](m)
  return m
}

export const draw = (time: number) => {
  const i = shots.findLastIndex(shot => shot.start <= time)
  if (i < 0 || time >= shots[i].end) throw Error("Frame outside movie")
  const t = time - shots[i].start
  if (i && t < .5 && stored !== i - 1) {
    const last = shots[i - 1]
    still(i - 1, last.end - last.start - .001)
    previous.getContext("2d").drawImage(stage, 0, 0)
    stored = i - 1
  }
  transition(still(i, t), previous)
  caption(time)
  return stage
}
