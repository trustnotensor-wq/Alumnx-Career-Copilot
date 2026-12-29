import { type Motion, tween } from "#film/motion"
import { callout, panel, still } from "#film/frame"
import { alpha, appear, box, ctx, deep, green, grey, group, ice, ink, label, lime, line, mist,
  paper, pathBox, text, white } from "#film/stage"

const dashboard = (m: Motion) => {
  const { p, t } = m
  appear(p[0], () => {
    text("Reviewer", 92, 295, 94, paper, "Strong", 590)
    text("dashboard", 92, 409, 119, lime, "Accent", 605)
  })
  const info = [["17", "completed replies"], ["1", "Happy vote"], ["16", "AI ratings · Neutral"]]
  info.forEach(([n, name], i) => appear(p[i + 1], () => {
    const base = 546 + i * 118
    text(n, 94, base, 81, i === 1 ? lime : white, "Strong", 125)
    text(name, 242, base - 9, 39, paper, "Body", 420)
  }))
  // Show the actual vote controls from the candidate's chat before explaining precedence.
  alpha(p[1] * (1 - tween(t, 5, .36)), () => {
    const vote = still("langgraph")
    const ratio = vote.width / 350
    pathBox(95, 818, 459, 119, 27)
    ctx.clip()
    ctx.drawImage(vote, 14 * ratio, 111.5 * ratio, 135 * ratio, 35 * ratio, 95, 818, 459, 119)
  })
  appear(p[5], () => label("Human votes take priority", 98, 897, mist, 26))

  // Move from the complete overview header to the human and automated distributions.
  const im = still("dashboard")
  const zoom = tween(t, 1.69, 1.31, "power2.inOut")
  const x = 716, y = 169, w = 1110, h = 729
  const sc = w / 760 * (1 + .97 * zoom)
  group(() => {
    pathBox(x, y, w, h, 30)
    ctx.clip()
    ctx.drawImage(im, x, y - (225 * zoom) * sc, 760 * sc, im.height / im.width * 760 * sc)
    callout(x + 12 * sc, y + (288 - 225 * zoom) * sc, 365 * sc, 71 * sc, zoom * (1 - p[3] * .77 + p[5] * .77))
    callout(x + 12 * sc, y + (364 - 225 * zoom) * sc, 365 * sc, 71 * sc, p[3] * (1 - p[5] * .68))
  })
}

const meter = (m: Motion) => {
  const { p, t } = m
  appear(p[0], () => {
    label("Shared Gemini budget", 96, 235, green)
    text("$2", 86, 412, 173, ink, "Strong")
    text("per rolling 24 hours", 336, 385, 51, green, "Accent", 552)
  })
  const titles = ["Reserve", "Call", "Reconcile"]
  titles.forEach((s, i) => {
    const x = 94 + i * 275
    appear(tween(t, .42 + i * .51), () => {
      box(x, 475, 239, 92, 22, i === 2 ? deep : ice)
      text(s, x + 119, 536, 36, i === 2 ? paper : deep, "Strong", 219, "center")
      if (i < 2) line(x + 239, 520, x + 275, 520, green, 4)
    })
  })
  appear(p[3], () => {
    label("This chat    /    Estimated USD", 94, 708, grey)
    text("$0.0010745", 89, 823, 98, green, "Strong", 805)
  })
  appear(p[5], () => text("Includes automated ratings.", 96, 899, 37, grey))
  const slide = tween(t, 2.61, .95, "power2.inOut")
  if (slide < 1) panel("usage", 270, [55, 386, 232, 91, p[2]])
  alpha(slide, () => {
    const x = 970, y = 158, w = 858
    box(x, y, w, 767, 32, deep)
    label("Reviewer dashboard", x + 52, y + 81, lime)
    const im = still("dashboard")
    const r = im.width / 760
    group(() => {
      pathBox(x + 30, y + 128, w - 60, 310, 19)
      ctx.clip()
      ctx.drawImage(im, 377 * r, 497 * r, 376 * r, 146 * r, x + 30, y + 128, w - 60, 310)
    })
    text("2,190", x + 57, y + 601, 93, white, "Strong")
    text("167", x + 487, y + 601, 93, white, "Strong")
    line(x + 435, y + 510, x + 435, y + 689, "#a2f3c468", 2)
    label("Input tokens", x + 59, y + 671, mist, 28)
    label("Output tokens", x + 490, y + 671, mist, 28)
  })
}

const proof = (m: Motion) => {
  const { p, t } = m
  appear(p[0], () => {
    text("Which suggestions fit?", 90, 266, 91, ink, "Strong")
    label("16 simulated searches", 1485, 244, green)
  })
  const series = [
    { name: "First three résumé results", relevant: 6, shown: 48, offset: .48 },
    { name: "Both searches + ranking", relevant: 31, shown: 31, offset: 2.21 },
  ]
  series.forEach(({ name, relevant, shown, offset }, i) => {
    const y = 414 + 215 * i
    appear(tween(t, offset), () => {
      text(name, 94, y, 51, deep, "Strong", 831)
      text(relevant + " of " + shown + " relevant", 1825, y, 44, i === 0 ? grey : green, "Strong", 590, "right")
    })
    for (let j = 0; j < shown; j++) {
      const revealed = tween(t, offset + .027 * j, .4)
      const h = 77 * revealed
      box(96 + j * 36, y + 115 - h, 29, h, 6, j < relevant ? green : "#bdcdc5")
    }
  })
  appear(p[5], () => {
    box(92, 811, 1736, 112, 25, deep)
    text("31 of 32 eligible jobs shown", 130, 883, 39, lime, "Strong")
    text("One fourth-place fit fell outside the three-card limit.", 754, 883, 37, white, "Body", 1037)
  })
}
export const results = (m: Motion) => {
  if (m.id === "dashboard") dashboard(m)
  else if (m.id === "meter") meter(m)
  else proof(m)
}
