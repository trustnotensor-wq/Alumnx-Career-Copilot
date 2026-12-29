import { loadImage, type Canvas } from "@napi-rs/canvas"
import { duration } from "#film/clock"
import { beats } from "#film/story"
import { type Motion, tween } from "#film/motion"
import { alpha, appear, box, ctx, deep, dot, green, grey, group, height, ink, lime,
  line, mark, mist, paper, pathBox, text, white, width } from "#film/stage"

const names = ["skills", "empty", "experience", "resume", "python", "preview", "apply", "range",
  "match", "catch", "langgraph", "citation", "mcp", "pytest", "undo", "usage", "consent", "dashboard"] as const
type Still = typeof names[number]
const images = await Promise.all(names.map(n => loadImage(import.meta.dir + "/shots/" + n + ".png")))
export const still = (name: Still) => images[names.indexOf(name)]
const chapters = beats.flatMap((b, i) => "chapter" in b ? [{ i, name: b.chapter }] : [])
const darkScenes = new Set(["hook", "search", "pool", "catch", "source", "dashboard", "end"])
export const isDark = (m: Motion) => darkScenes.has(m.id)

export const backdrop = (m: Motion) => {
  const dark = isDark(m)
  const color = dark ? paper : deep
  const bg = ctx.createLinearGradient(180, 0, 1650, 980)
  bg.addColorStop(0, dark ? "#062f2a" : paper)
  bg.addColorStop(1, dark ? "#075247" : "#edf3e8")
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)
  // A faint drafting grid only over the demonstration area.
  for (let i = 0; i < 21; i++) for (let j = 0; j < 18; j++) {
    dot(940 + i * 48, 150 + j * 44, 1.55, dark ? "#c9ffdc25" : "#1259461e")
  }
  mark(118, 72, .89, dark)
  text("Alumnx Career Copilot", 165, 83, 32, color, "Strong")
  const current = chapters.findLastIndex(c => c.i <= m.index)
  const chapter = m.id === "end" ? "OPEN THE LIVE CHAT" : ("0" + (current + 1)).slice(-2) + "    /    " + chapters[current].name.toUpperCase()
  text(chapter, 1828, 81, 24, dark ? mist : grey, "Label", 960, "right")
  line(92, 122, 1828, 122, dark ? "#ffffff36" : "#123d3533", 1.8)
}

export const heading = (m: Motion, first: string, second: string, y = 325, size = 88, accentSize = 114) => {
  const dark = isDark(m)
  appear(m.p[0], () => text(first, 92, y, size, dark ? paper : ink, "Strong", 839))
  appear(m.p[1], () => text(second, 92, y + 113, accentSize, dark ? lime : green, "Accent", 843))
}

export const callout = (x: number, y: number, w: number, h: number, p: number) =>
  alpha(p, () => {
    box(x, y, w, h, 12, "#c8f8841c", green, 4)
    box(x - 5, y - 5, w + 10, h + 10, 16, "transparent", white, 2)
  })

type Focus = [number, number, number, number, number]
// Pan within an unmodified, high-resolution capture. Coordinates use a 350-unit design grid.
export const panel = (name: Exclude<Still, "dashboard">, top: number, focus?: Focus, after?: () => void) => {
  const x = 972, y = 156, w = 856, h = 772, header = 43, scale = w / 350
  const im = still(name), ratio = im.width / 350
  group(() => {
    ctx.shadowBlur = 42
    ctx.shadowColor = "#04262032"
    ctx.shadowOffsetY = 15
    box(x, y, w, h, 32, white)
  })
  group(() => {
    pathBox(x, y, w, h, 32)
    ctx.clip()
    ctx.drawImage(im, 0, 0, im.width, header * ratio, x, y, w, header * scale)
    const view = h / scale - header
    const start = Math.max(header, Math.min(top, im.height / ratio - view))
    const cy = y + header * scale
    ctx.drawImage(im, 0, start * ratio, im.width, view * ratio, x, cy, w, view * scale + .5)
    if (focus) {
      const [fx, fy, fw, fh, p] = focus
      callout(x + fx * scale, cy + (fy - start) * scale, fw * scale, fh * scale, p)
    }
    after?.()
  })
  box(x, y, w, h, 32, "transparent", "#092f2b26", 2)
}

const parseStamp = (stamp: string) => {
  const [hours, minutes, sec, ms] = stamp.split(/[:,]/).map(Number)
  return hours * 3600 + minutes * 60 + sec + ms / 1000
}
const words = (await Bun.file(import.meta.dir + "/english.srt").text()).trim().split("\n\n").map(block => {
  const [, times, ...lines] = block.split("\n")
  const [start, end] = times.split(" --> ").map(parseStamp)
  return { start, end, phrase: lines.join(" ") }
})

export const caption = (time: number, visible = true) => {
  const c = words.find(w => w.start <= time && w.end > time)
  if (visible && c) {
    ctx.font = '36px "Body"'
    const w = ctx.measureText(c.phrase).width + 68
    box((width - w) / 2, 963, w, 74, 18, "#061f1ef2")
    text(c.phrase, 960, 1012, 36, white, "Body", 1710, "center")
  }
  line(0, 1077, width, 1077, "#79959066", 6)
  line(0, 1077, width * time / duration, 1077, "#52cd8a", 6)
}

export const transition = (m: Motion, last?: Canvas) => {
  if (m.index === 0 || m.t >= .5 || !last) return
  const t = tween(m.t, 0, .5, "power2.inOut")
  const edge = -240 + t * (width + 360)
  const tail = edge - 68 * (1 - t)
  const previous = beats[m.index - 1].id
  group(() => {
    ctx.beginPath()
    ctx.rect(edge, 0, width, height)
    ctx.clip()
    ctx.drawImage(last, 0, 0)
  })
  ctx.fillStyle = darkScenes.has(previous) ? lime : green
  ctx.fillRect(tail, 0, edge - tail + 3, height)
}
