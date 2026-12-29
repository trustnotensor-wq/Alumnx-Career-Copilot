import QRCode from "qrcode"
import { type Motion, tween } from "#film/motion"
import { panel } from "#film/frame"
import { alpha, appear, box, ctx, deep, dot, green, grey, ink, label, lime, line, mist, move,
  paper, salmon, gold, text, white } from "#film/stage"

const url = "alumnx-career-copilot.vercel.app"
const qr = QRCode.create("https://" + url + "/", { errorCorrectionLevel: "M" }).modules

const listing = (i: number, m: Motion) => {
  const col = i % 3, row = Math.floor(i / 3)
  const deal = tween(m.t, i * .075, 1.35, "power3.inOut")
  const decision = tween(m.t, 1.7 + .14 * i)
  const x = 1400 + (col - 1) * (111 + deal * 130)
  const y = 546 + (row - 1) * (154 + deal * 80)
  const tone = i < 7 ? salmon : gold
  move(x, y, .86 + .14 * deal, () => {
    box(-104, -98, 208, 196, 23, "#042c2777")
    box(-104, -106, 208, 196, 23, "#eef6e8")
    label("0" + (i + 1), -77, -45, grey, 27)
    line(-73, -3, 69, -3, "#54766b", 10)
    line(-73, 22, i % 2 ? 6 : 36, 22, "#bacdc0", 10)
    line(-73, 47, 10, 47, "#bacdc0", 10)
    alpha(decision, () => move(60, -56, decision, () => {
      dot(0, 0, 28, tone)
      if (i < 7) {
        line(-9, -9, 9, 9, ink, 4)
        line(-9, 9, 9, -9, ink, 4)
      } else text("?", 0, 11, 33, ink, "Strong", 48, "center")
    }))
  }, (1 - deal) * (.23 * (col - 1) + .04 * row))
}

const hook = (m: Motion) => {
  label("Python   /   Bengaluru", 95, 258, mist, 29)
  text("9 listings.", 89, 433, 138, paper, "Strong", 915)
  appear(m.p[2], () => text("0 recommendations.", 88, 590, 124, lime, "Accent", 943), 44)
  appear(m.p[4], () => {
    line(98, 734, 98 + 84 * m.p[4], 734, lime, 5)
    text("Why were all nine held back?", 211, 748, 44, paper, "Body", 785)
  })
  for (let i = 0; i < 9; i++) listing(i, m)
}
const intro = (m: Motion) => {
  appear(m.p[0], () => {
    text("Alumnx", 88, 328, 119, ink, "Strong")
    text("Career Copilot", 88, 462, 127, green, "Accent")
  })
  appear(m.p[1], () => label("One conversation   /   Fictional profile", 94, 536, grey, 23))
  appear(m.p[2], () => {
    box(94, 625, 760, 99, 32, "#d9fdd3", "#b6dfbc")
    const query = "Find Python jobs in Bengaluru"
    const count = Math.round(tween(m.t, 1.13, 2.8, "none") * query.length)
    const span = text(query.slice(0, count), 127, 688, 39, deep, "Body", 681)
    if (count < query.length) line(132 + span, 650, 132 + span, 700, green, 3)
  })
  appear(m.p[5], () => label("Hosted demo   ·   30 Dec 2026 IST", 95, 810, green))
  appear(m.p[1], () => panel("empty", 107 + 6 * m.p[5]), 60)
}

const end = (m: Motion) => {
  appear(m.p[0], () => text("Which jobs", 90, 369, 131, paper, "Strong"))
  appear(m.p[1], () => text("fit you?", 90, 551, 188, lime, "Accent"))
  appear(m.p[2], () => text(url, 96, 719, 49, white, "Strong", 1015))
  appear(m.p[4], () => text("Sample résumé in the GitHub README", 96, 799, 36, mist))
  const cell = 14, w = qr.size * cell, x = 1450 - w / 2, y = 492 - w / 2
  appear(m.p[2], () => {
    box(x - 62, y - 62, w + 124, w + 124, 40, white)
    ctx.fillStyle = ink
    for (let j = 0; j < qr.size; j++) for (let i = 0; i < qr.size; i++) {
      if (qr.get(j, i)) ctx.fillRect(x + i * cell, y + j * cell, cell, cell)
    }
  }, 25)
  appear(m.p[3], () => text("Scan to open the chat", 1450, 859, 39, lime, "Strong", 730, "center"))
}

export const cover = (m: Motion) => {
  if (m.id === "hook") hook(m)
  else if (m.id === "intro") intro(m)
  else if (m.id === "end") end(m)
  else throw Error(m.id)
}
