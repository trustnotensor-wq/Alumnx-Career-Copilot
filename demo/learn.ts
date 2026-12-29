import { heading, panel } from "#film/frame"
import { type Motion, tween } from "#film/motion"
import { alpha, appear, box, deep, dot, green, grey, ice, ink, label, lime, line, mist, paper,
  text, tick } from "#film/stage"

const skills = (m: Motion) => {
  heading(m, "What should I", "learn first?", 278, 82, 112)
  const list = ["JavaScript", "REST APIs", "LangChain", "FastAPI", "LangGraph"]
  appear(m.p[1], () => label("Mentions across two jobs", 96, 488, grey))
  list.forEach((skill, i) => {
    const y = 564 + i * 73
    appear(tween(m.t, 1.35 + i * .25), () => {
      const pick = i === 4 ? m.p[4] : 0
      alpha(pick, () => box(84, y - 50, 788, 69, 17, deep))
      const color = pick > .4 ? lime : ink
      text(skill, 108, y, 38, color, "Strong")
      dot(429, y - 12, 12, pick > .4 ? lime : green)
      dot(473, y - 12, 12, "#c5d3c7")
      text("1 of 2", 535, y, 33, color, "Body")
      alpha(pick, () => label("My pick", 713, y - 4, lime, 24))
    })
  })
  panel("skills", 81 + 47 * m.p[3], [15, 339, 280, 23, m.p[4]])
}

const lessons = (m: Motion) => {
  appear(m.p[0], () => {
    label("AI FDE Accelerator   /   §3.1", 96, 238)
    text("Find the lesson", 92, 356, 90, ink, "Strong", 836)
  })
  const rows = [
    ["LangGraph", "Week 2", "Building AI Agents  ·  Line 134"],
    ["MCP", "Week 6", "Tool Integration with MCP  ·  Line 138"],
  ]
  rows.forEach(([skill, week, detail], i) => {
    const y = 502 + 223 * i
    appear(m.p[i ? 4 : 1], () => {
      text(skill, 95, y, 58, deep, "Strong")
      appear(m.p[i ? 5 : 3], () => {
        text(week, 834, y, 83, green, "Accent", 310, "right")
        text(detail, 96, y + 73, 35, grey, "Body", 804)
      })
      line(96, y + 116, 841, y + 116, "#abc3b5")
    })
  })
  if (m.p[4] < 1) panel("langgraph", 150 + 11 * m.p[3], [19, 255, 277, 35, m.p[2]])
  alpha(m.p[4], () => panel("mcp", 49, [16, 51, 282, 36, m.p[5]]))
}

const source = (m: Motion) => {
  heading(m, "How a citation", "gets checked", 282, 82, 106)
  const steps = [["PostgreSQL", "Retrieve reviewed passages."],
    ["Gemini 3.5 Flash-Lite", "Choose a source ID."],
    ["Next.js server", "Validate the ID and quote the row."]]
  steps.forEach(([tool, job], i) => {
    const y = 505 + i * 151
    appear(m.p[1 + i], () => {
      if (i > 0) line(119, y - 110, 119, y - 22, "#91c0ab", 3)
      dot(119, y - 4, 24, lime)
      tick(119, y - 4, 11, deep)
      label(tool, 176, y + 3, mist, 24)
      text(job, 173, y + 56, 38, paper, "Body", 760)
    })
  })
  panel("citation", 209 + m.p[3] * 27, [21, 426, 274, 36, m.p[4]])
}

const missing = (m: Motion) => {
  heading(m, "Do they teach", "pytest?", 302, 83, 120)
  appear(m.p[3], () => {
    label("Source check", 96, 569, grey)
    text("No lesson found in the", 94, 662, 61, deep, "Strong", 829)
    text("reviewed curriculum.", 94, 739, 61, deep, "Strong", 829)
  })
  appear(m.p[5], () => text("Document revision  ·  29 Dec 2026", 96, 854, 33, grey))
  panel("pytest", 120 + 35 * m.p[2], [15, 239, 231, 52, m.p[3]])
}

const undo = (m: Motion) => {
  heading(m, "Undo restores", "Bengaluru.", 282, 86, 115)
  appear(tween(m.t, 1.78), () => {
    dot(111, 466, 20, green)
    tick(111, 466, 9, paper)
    label("Restored after reload", 151, 475, green, 27)
  })
  appear(m.p[3], () => {
    text("8", 90, 675, 206, ink, "Strong")
    text("follow-ups", 264, 601, 59, deep, "Strong")
    text("on one snapshot", 263, 669, 47, grey)
  })
  appear(m.p[4], () => {
    box(90, 735, 798, 80, 20, ice)
    text("0 new searches   /   0 foreground AI calls", 117, 787, 35, deep, "Strong", 754)
  })
  appear(m.p[5], () => text("Background ratings still count toward cost.", 95, 886, 34, grey, "Body", 829))
  panel("undo", 191 + 39 * m.p[2], [17, 345, 283, 47, m.p[2]])
}

export const learn = (m: Motion) => {
  if (m.id === "skills") skills(m)
  else if (m.id === "lessons") lessons(m)
  else if (m.id === "source") source(m)
  else if (m.id === "missing") missing(m)
  else undo(m)
}
