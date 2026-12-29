import { createCanvas, GlobalFonts } from "@napi-rs/canvas"

const register = (face: string, family: string, weight: number, style = "normal") => {
  const path = import.meta.dir + "/node_modules/@fontsource/" + family + "/files/"
    + family + "-latin-" + weight + "-" + style + ".woff2"
  if (!GlobalFonts.registerFromPath(path, face)) throw Error("Missing font " + face)
}
register("Body", "dm-sans", 500)
register("Strong", "dm-sans", 700)
register("Heavy", "dm-sans", 900)
register("Accent", "instrument-serif", 400, "italic")
register("Figure", "instrument-serif", 400)
register("Label", "ibm-plex-mono", 500)
export type Face = "Body" | "Strong" | "Heavy" | "Accent" | "Figure" | "Label"
export const width = 1920, height = 1080
export const stage = createCanvas(width, height)
export const ctx = stage.getContext("2d")
export const ink = "#092f2b", deep = "#073e36", green = "#007260", white = "#ffffff"
export const paper = "#f7f6ef", lime = "#c1fa88", ice = "#d9efdb", rust = "#a34227"
export const grey = "#45655e", mist = "#b7d3c9", salmon = "#ffa789", gold = "#ffe095"

export const group = (draw: () => void) => {
  ctx.save()
  draw()
  ctx.restore()
}
export const move = (x: number, y: number, scale: number, draw: () => void, angle = 0) =>
  group(() => {
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(scale, scale)
    draw()
  })
export const alpha = (p: number, draw: () => void) => {
  if (p > .001) group(() => {
    ctx.globalAlpha *= Math.min(1, p)
    draw()
  })
}
export const appear = (p: number, draw: () => void, shift = 28) =>
  alpha(p, () => move(0, (1 - p) * shift, 1, draw))

export const text = (words: string, x: number, y: number, size: number, color = ink,
  face: Face = "Body", limit = 1820, align: CanvasTextAlign = "left") => {
  ctx.font = size + 'px "' + face + '"'
  ctx.textAlign = align
  ctx.textBaseline = "alphabetic"
  const span = ctx.measureText(words).width
  if (span > limit + .5) throw Error("Text exceeds width by " + Math.ceil(span - limit) + "px · " + words)
  ctx.fillStyle = color
  ctx.fillText(words, x, y)
  return span
}
export const label = (words: string, x: number, y: number, color = green, size = 25) =>
  text(words.toUpperCase(), x, y, size, color, "Label")
export const pathBox = (x: number, y: number, w: number, h: number, radius: number) => {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(radius, w / 2, h / 2)))
}
export const box = (x: number, y: number, w: number, h: number, r: number, fill: string,
  stroke?: string, thickness = 2) => {
  if (w < .01 || h < .01) return
  pathBox(x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.lineWidth = thickness
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
}
export const line = (x: number, y: number, u: number, v: number, color: string, w = 2) => {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(u, v)
  ctx.lineWidth = w
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.strokeStyle = color
  ctx.stroke()
}
export const dot = (x: number, y: number, r: number, color: string) => {
  if (r <= 0) return
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 2 * Math.PI)
  ctx.fillStyle = color
  ctx.fill()
}
export const tick = (x: number, y: number, size: number, color: string) => {
  line(x - size, y, x - .26 * size, y + size * .72, color, size * .30)
  line(x - .26 * size, y + size * .72, x + size, y - size * .73, color, size * .30)
}
export const mark = (x: number, y: number, scale = 1, dark = false) =>
  move(x, y, scale, () => {
    dot(0, 0, 32, dark ? lime : deep)
    ctx.fillStyle = ctx.strokeStyle = dark ? deep : lime
    ctx.beginPath()
    ctx.moveTo(-21, -5)
    ctx.lineTo(0, -15)
    ctx.lineTo(21, -5)
    ctx.lineTo(0, 5)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.lineWidth = 3
    ctx.lineCap = "round"
    ctx.moveTo(-12, 3)
    ctx.lineTo(-12, 10)
    ctx.quadraticCurveTo(0, 19, 12, 10)
    ctx.lineTo(12, 3)
    ctx.moveTo(19, -5)
    ctx.lineTo(19, 9)
    ctx.stroke()
  })
