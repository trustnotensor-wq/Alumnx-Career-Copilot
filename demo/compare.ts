import { heading, panel } from "#film/frame"
import { type Motion, tween } from "#film/motion"
import { alpha, appear, box, deep, dot, green, grey, ink, label, lime, line, mist, paper, text,
  tick, white } from "#film/stage"

const preview = (m: Motion) => {
  const { p } = m
  heading(m, "What if I add", "Hyderabad?", 286, 84, 114)
  appear(p[2], () => {
    label("Saved city", 96, 518, grey)
    text("Bengaluru", 93, 596, 61, deep, "Strong")
    text("0 fits", 884, 596, 53, grey, "Body", 195, "right")
    line(94, 639, 884, 639, "#9cbcb2")
  })
  appear(p[3], () => {
    label("Preview only", 96, 716, green)
    text("Bengaluru or Hyderabad", 94, 780, 43, ink, "Strong", 580)
    appear(p[4], () => {
      box(702, 716, 184, 89, 25, deep)
      text("2 fits", 794, 778, 47, lime, "Strong", 165, "center")
    })
  })
  appear(p[5], () => text("The original filter stays in place.", 95, 895, 37, grey))
  panel("preview", 188 + 44 * p[3], [16, 307, 284, 88, p[3]])
}

const apply = (m: Motion) => {
  const { p } = m
  heading(m, "Change applied.", "Two matches.", 289, 81, 106)
  const jobs = [["Heizen", "Forward Deployed Software Engineer"], ["DataBeat", "AI Automation Engineer"]]
  jobs.forEach(([employer, title], i) => {
    const y = 469 + i * 196
    appear(p[2 + i], () => {
      const chosen = i === 1 ? p[4] : 0
      box(92, y, 806, 172, 26, white, "#cedad3")
      alpha(chosen, () => box(92, y, 806, 172, 26, deep))
      const accent = chosen > .42 ? lime : green
      label("0" + (i + 1), 124, y + 73, accent, 27)
      text(employer, 199, y + 76, 51, accent, "Strong", 510)
      text(title, 202, y + 130, 33, chosen > .42 ? paper : grey, "Body", 669)
      alpha(chosen, () => {
        line(791, y + 59, 845, y + 59, lime, 4)
        line(845, y + 59, 825, y + 39, lime, 4)
        line(845, y + 59, 825, y + 79, lime, 4)
      })
    })
  })
  panel("apply", 189 + 43 * p[5], [14, 239, 289, 50, p[2] * (1 - p[5])])
}

const fit = (m: Motion) => {
  const { p, t } = m
  heading(m, "DataBeat", "Why it fits", 279, 86, 109)
  appear(p[1], () => {
    label("Job listing", 98, 499, grey)
    label("Résumé evidence", 489, 499, grey)
  })
  const facts = [["Python", "Python"], ["SQL", "SQL"], ["0–3 years", "3 years"]]
  facts.forEach(([posting, evidence], i) => {
    const y = 587 + i * 110
    appear(tween(t, .65 + i * .79), () => {
      text(posting, 96, y, 45, ink, "Strong")
      line(96, y + 35, 858, y + 35, "#a5c5b6")
    })
    appear(tween(t, [2.51, 2.85, 4.89][i]), () => {
      line(347, y - 15, 428, y - 15, green, 3)
      dot(348, y - 15, 6, green)
      dot(428, y - 15, 6, green)
      text(evidence, 485, y, 45, green, "Strong")
      dot(822, y - 16, 26, green)
      tick(822, y - 16, 12, white)
    })
  })
  if (p[4] < 1) panel("match", 96 + p[3] * 9, [25, 300, 263, 30, p[3]])
  alpha(p[4], () => panel("range", 104 + p[4] * 3, [26, 299, 262, 31, p[5]]))
}

const caveat = (m: Motion) => {
  heading(m, "The catch", "LangGraph", 304, 84, 129)
  appear(m.p[2], () => {
    label("Job post", 96, 574, mist)
    text("Listed", 426, 583, 45, paper, "Strong")
    line(96, 629, 853, 629, "#d4f4da55")
  })
  appear(m.p[3], () => {
    label("Résumé", 96, 715, mist)
    text("Unverified", 426, 724, 45, lime, "Strong")
  })
  appear(m.p[5], () => text("Ask the employer if it’s required.", 95, 864, 42, paper))
  const q = m.p[5]
  panel("catch", 117 + q * 31, q > .24 ? [24, 325, 267, 38, q] : [27, 184, 259, 106, m.p[2]])
}

export const compare = (m: Motion) => {
  if (m.id === "preview") preview(m)
  else if (m.id === "apply") apply(m)
  else if (m.id === "fit") fit(m)
  else caveat(m)
}
