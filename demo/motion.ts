import { gsap } from "gsap"
import { beats, type Scene } from "#film/story"
import { schedule } from "#film/clock"

export const shots = schedule(await Bun.file(import.meta.dir + "/seconds.json").json())

// Reveal times follow the spoken clauses, with a short lead for reading.
const cue: Record<Scene, number[]> = {
  hook: [0, .18, 1.48, 2.14, 3.34, 4.31],
  intro: [0, .24, .71, 1.38, 2.48, 3.47],
  profile: [0, .46, 2.18, 2.91, 3.4, 4.41],
  dates: [0, .45, 1.23, 2.58, 3.84, 5.02],
  search: [0, .56, 1.89, 3.42, 4.35, 5.52],
  rank: [0, .37, 1.35, 2.77, 4.46, 5.22],
  exclude: [0, .24, .64, 1.9, 2.94, 3.6],
  pool: [0, .12, .22, 1.17, 1.89, 2.35],
  preview: [0, .24, .62, 1.56, 2.13, 3.96],
  apply: [0, .47, .96, 1.69, 2.55, 3.49],
  fit: [0, .47, 1.49, 2.53, 4.25, 4.96],
  catch: [0, .48, 1.38, 2.90, 4.54, 5.37],
  skills: [0, .35, 1.63, 2.44, 4.24, 5.21],
  lessons: [0, .4, 1.22, 2.73, 4.03, 5.28],
  source: [0, .37, 1.34, 2.00, 3.12, 4.05],
  missing: [0, .3, .88, 1.67, 2.37, 3.24],
  undo: [0, .51, .91, 3.79, 5.01, 6.20],
  dashboard: [0, .32, .87, 2.71, 3.31, 5.35],
  meter: [0, .42, 1.51, 2.98, 3.46, 5.34],
  architecture: [0, .32, .68, 2.52, 3.74, 5.12],
  proof: [0, .45, 1.28, 2.27, 3.61, 5.18],
  end: [0, .3, .82, 1.38, 1.95, 2.73],
}

const track = (i: number) => {
  const shot = shots[i]
  const duration = shot.end - shot.start
  const timer = { travel: 0, enter: 0, leave: 0 }
  const tl = gsap.timeline({ paused: true })
  tl.to(timer, { travel: 1, duration, ease: "none" }, 0)
    .to(timer, { enter: 1, duration: .48, ease: "power3.out" }, 0)
    .to(timer, { leave: 1, duration: .32, ease: "power2.in" }, duration - .32)
  const steps = cue[shot.id].map((position, n) => {
    const state = { progress: 0 }
    tl.to(state, { progress: 1, duration: n === 0 ? .55 : .71, ease: "power3.out" },
      Math.min(position, duration - .82))
    return state
  })
  return (t: number) => {
    tl.seek(t, true)
    return { id: beats[i].id, index: i, t, duration, travel: timer.travel, enter: timer.enter,
      leave: timer.leave, p: steps.map(s => s.progress) }
  }
}
const tracks = shots.map((_, i) => track(i))
gsap.ticker.sleep()
export const motion = (index: number, elapsed: number) => tracks[index](elapsed)
export type Motion = ReturnType<typeof motion>
export const tween = (at: number, start: number, span = .6, ease = "power2.out") =>
  gsap.parseEase(ease)(Math.min(1, Math.max(0, (at - start) / span)))
