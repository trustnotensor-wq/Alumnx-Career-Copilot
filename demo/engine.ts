import { heading, panel } from "#film/frame"
import { type Motion, tween } from "#film/motion"
import { appear, box, ctx, deep, dot, gold, green, grey, ice, ink, label, lime, line, mist,
  paper, rust, salmon, text, white } from "#film/stage"

const search = (m: Motion) => {
  const { p, t } = m
  appear(p[0], () => {
    text("Two searches.", 90, 264, 92, paper, "Strong")
    text("One snapshot.", 746, 264, 105, lime, "Accent")
    label("Alumnx Jobs / MCP", 1520, 248, mist, 26)
  })
  for (let i = 0; i < 2; i++) {
    const y = 424 + i * 224
    const tone = i === 0 ? lime : gold
    const wire = (v: number) => ({
      x: 708 + 512 * v, y: y + (536 - y) * v * v * (3 - 2 * v),
    })
    appear(p[i + 1], () => {
      box(92, y - 83, 610, 166, 26, "#ffffff11", "#c8e4dd50")
      label(i ? "Redacted résumé" : "Keyword query", 133, y - 23, tone)
      text(i ? "Python, SQL, TypeScript" : "Python", 130, y + 42, 43, white, "Strong", 546)
      ctx.beginPath()
      for (let a = 0; a <= 100; a++) {
        const u = wire(a / 100)
        ctx.lineTo(u.x, u.y)
      }
      ctx.strokeStyle = "#79a296"
      ctx.lineWidth = 3
      ctx.stroke()
      dot(708, y, 7, tone)
      for (let j = 0; j < 5; j++) {
        const f = tween(t, 1.05 + .27 * j + i * .58, 2, "power1.inOut")
        const point = wire(f)
        const r = 10 * Math.min(1, f * 12, (1 - f) * 12)
        dot(point.x, point.y, r, tone)
      }
      label("Up to 5", 765, y - 32 + i * 88, mist, 22)
    })
  }
  appear(p[3], () => {
    box(1208, 340, 618, 392, 38, ice)
    label("Dated job pool", 1260, 421, deep)
    text("9", 1247, 620, 204, deep, "Strong", 195)
    text("distinct jobs", 1433, 595, 55, deep, "Accent", 338)
    text("30 Dec 2026  ·  2:35 AM IST", 1261, 685, 31, deep, "Body")
  })
  appear(p[5], () => {
    dot(115, 864, 12, gold)
    text("Promise.allSettled", 151, 878, 42, gold, "Label")
    text("5 s shared deadline   /   Partial results if one search fails", 680, 878, 40, paper, "Body", 1140)
  })
}

const rank = (m: Motion) => {
  const { p, t } = m
  appear(p[0], () => {
    text("How the shortlist is built", 91, 258, 87, ink, "Strong")
    label("Deterministic ranking", 1460, 241, green)
  })
  const steps = [
    ["Merge duplicates", "Job ID first, then an unambiguous listing URL."],
    ["Check constraints", "Exclude conflicts. Hold uncertain cases for confirmation."],
    ["Rank up to three", "Role fit, skill evidence and stated preferences."],
  ]
  steps.forEach(([action, detail], i) => {
    const y = 374 + 179 * i
    const arrive = p[[1, 3, 4][i]]
    appear(arrive, () => {
      line(93, y - 66, 93 + 1730 * arrive, y - 66, "#9bb8ac")
      label("0" + (i + 1), 96, y + 33, green, 31)
      text(action, 194, y + 35, 49, ink, "Strong", 474)
      text(detail, 684, y + 32, 35, grey, "Body", 975)
      if (i === 0) {
        for (let k = 0; k < 2; k++) {
          const x = 1675 + 72 * k + 36 * (1 - 2 * k) * p[2]
          box(x, y - 24, 65, 81, 11, k ? green : deep)
          line(x + 13, y, x + 52, y, paper, 4)
          line(x + 13, y + 15, x + 38, y + 15, ice, 4)
        }
      } else if (i === 1) {
        for (let j = 0; j < 3; j++) line(1685 + j * 17, y - 12 + 28 * j,
          1805 - j * 17, y - 12 + 28 * j, [rust, "#be7b29", green][j], 12)
      } else {
        for (let k = 0; k < 3; k++) {
          const h = (80 - k * 19) * tween(t, 4.46 + k * .13)
          box(1685 + k * 45, y + 55 - h, 33, h, 5, green)
        }
      }
    })
  })
  appear(p[5], () => {
    box(92, 827, 1736, 99, 24, deep)
    text("Ties follow portal order, then a stable job ID.", 133, 892, 40, paper, "Body")
    label("No invented scores", 1450, 888, lime, 26)
  })
}

const exclude = (m: Motion) => {
  const { p } = m
  heading(m, "Senior AI", "Platform Engineer", 295, 82, 103)
  const bars = [["Job minimum", 7, rust], ["Résumé", 3, green]] as const
  bars.forEach(([name, n, tone], i) => {
    const y = 520 + i * 142
    appear(p[i + 2], () => {
      text(name, 96, y, 35, grey)
      box(96, y + 26, 646, 32, 16, "#dce5da")
      box(96, y + 26, 646 * p[i + 2] * n / 7, 32, 16, tone)
      text(n + (i ? " yrs" : "+ yrs"), 769, y + 56, 37, tone, "Strong")
    })
  })
  appear(p[4], () => text("Excluded on experience", 93, 852, 46, rust, "Strong", 774))
  panel("experience", 125 + 27 * p[2], [16, 229, 283, 83, p[2]])
}

const pool = (m: Motion) => {
  heading(m, "Bengaluru", "Why zero fits?", 287, 86, 108)
  const rows = [["7", "Conflicts", salmon], ["2", "Need confirmation", gold], ["0", "Supported fits", lime]]
  rows.forEach(([n, meaning, hue], i) => {
    const y = 556 + 140 * i
    appear(m.p[i + 2], () => {
      text(n, 90, y, 104, hue, "Strong")
      text(meaning, 206, y - 10, 41, paper, "Body")
      line(96, y + 31, 843, y + 31, "#b7d3c94d")
    })
  })
  panel("empty", 161 + 91 * m.p[3], [16, 274, 284, 166, m.p[3]])
}

export const engine = (m: Motion) => {
  if (m.id === "search") search(m)
  else if (m.id === "rank") rank(m)
  else if (m.id === "exclude") exclude(m)
  else pool(m)
}
