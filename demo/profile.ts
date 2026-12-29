import { type Motion, tween } from "#film/motion"
import { heading, panel } from "#film/frame"
import { alpha, appear, box, deep, dot, green, grey, ink, label, line, paper, rust, text,
  tick, white } from "#film/stage"

const trace = (m: Motion) => {
  const { p, t } = m
  heading(m, "Tap a skill.", "See the source.")
  const swap = tween(t, 2.28, .38)
  const tap = tween(t, 3.37, .34)
  const items = ["Consent before upload", "File discarded after processing", "Redacted excerpts kept in chat"]
  items.forEach((s, i) => appear([p[1], p[2], p[4]][i], () => {
    dot(118, 578 + 96 * i, 24, green)
    tick(118, 578 + 96 * i, 12, white)
    text(s, 169, 592 + 96 * i, 40, ink, "Body", 746)
  }))
  if (swap < 1) panel("consent", 275, [13, 472, 229, 37, p[1]])
  if (tap < 1) alpha(swap, () => panel("resume", 130))
  alpha(tap, () => panel("python", 88, [18, 278, 290, 48, p[5]]))
  const pulse = tween(t, 3.1, .79, "power1.inOut")
  alpha(Math.sin(pulse * Math.PI), () => {
    dot(1080, 686, 21 + 44 * pulse, "#e6ffb67a")
    dot(1080, 686, 19, deep)
    dot(1080, 686, 12, paper)
  })
}

const dates = (m: Motion) => {
  const { p, t } = m
  appear(p[0], () => {
    text("How much experience?", 88, 254, 83, ink, "Strong")
    label("Résumé  /  Employment dates", 1405, 238, grey)
  })
  const x = 440, w = 38
  for (let i = 0; i < 3; i++) {
    label(String(i + 2020), x + 12 * w * i, 365, grey, 29)
    line(x + 12 * w * i - 3, 393, x + 12 * w * i - 3, 699, "#b6c9bd")
  }
  const overlap = tween(t, 1.45, .8)
  alpha(overlap, () => {
    box(x + 18 * w - 2, 385, 6 * w, 232, 14, "#ffddc9")
    label("6 months", x + 18 * w + 41, 518, rust, 26)
  })
  const merge = tween(t, 2.66, 1.24, "power2.inOut")
  const row = (offset: number, n: number, y: number, delay: number, name: string) => {
    appear(tween(t, delay), () => text(name, 96, y + 48, 32, grey, "Strong", 317))
    for (let i = 0; i < n; i++) {
      const k = i + offset
      const show = tween(t, delay + .022 * i, .44)
      const color = k >= 18 && k < 24 && overlap > .4 ? rust : offset === 0 ? green : deep
      box(x + w * k, y, (w - 5) * show, 67, 6, color)
      alpha(merge, () => box(x + w * k, y + (646 - y) * merge, w - 5, 57, 6, green))
    }
  }
  row(0, 24, 401, .15, "Job A  ·  24 months")
  row(18, 18, 540, .68, "Job B  ·  18 months")
  appear(p[3], () => text("Distinct months", 96, 688, 35, green, "Strong"))
  appear(p[4], () => {
    text("24 + 18 − 6", 93, 870, 76, grey, "Body")
    text("= 36 months", 581, 870, 82, deep, "Strong")
    line(1152, 842, 1249, 842, green, 5)
    text("3 years", 1316, 870, 104, green, "Accent")
  })
}

export const profile = (m: Motion) => m.id === "profile" ? trace(m) : dates(m)
