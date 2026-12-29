import { type Motion, tween } from "#film/motion"
import { alpha, appear, box, deep, dot, green, grey, ice, ink, label, lime, line, paper, text, white } from "#film/stage"

export const architecture = (m: Motion) => {
  const { t, p } = m
  appear(p[0], () => {
    text("Who makes the decision?", 90, 246, 80, ink, "Strong")
    label("Job matching   /   Server side", 1320, 222, grey)
  })
  const wire = (x: number, y: number, x2: number, y2: number, delay: number) => {
    const u = tween(t, delay, .76, "power1.inOut")
    const a = x + u * (x2 - x), b = y + u * (y2 - y)
    alpha(u * 5, () => {
      line(x, y, a, b, green, 4)
      dot(a, b, 9, green)
    })
  }
  wire(450, 575, 609, 575, .42)
  wire(884, 480, 884, 398, 1.1)
  wire(1158, 574, 1347, 574, 2.6)
  wire(884, 678, 884, 774, 5.04)

  appear(p[0], () => {
    box(94, 493, 361, 165, 28, white, "#c1d5cc")
    label("Candidate", 130, 552, grey)
    text("Chat request", 129, 614, 41, ink, "Strong")
  })
  appear(p[1], () => {
    box(613, 478, 544, 198, 34, deep)
    label("Next.js on Vercel", 656, 542, lime)
    text("Route the request", 654, 620, 47, paper, "Strong", 470)
  })
  appear(p[2], () => {
    box(430, 294, 905, 108, 30, ice)
    text("Gemini 3.5 Flash-Lite", 468, 362, 36, deep, "Strong")
    text("Resolve ambiguous intent", 868, 361, 32, deep, "Body", 455)
  })
  appear(p[3], () => {
    box(1347, 390, 478, 361, 32, white, "#b6cfc1")
    label("Alumnx Jobs   /   MCP", 1384, 452, grey)
    text("Search twice", 1383, 521, 46, deep, "Strong")
    line(1386, 558, 1786, 558, "#a5bcb2")
    appear(p[4], () => {
      label("Server rules", 1384, 623, green)
      text("Filter and rank", 1383, 694, 46, deep, "Strong")
    })
  })
  appear(p[5], () => {
    box(205, 777, 1511, 136, 30, green)
    text("Neon PostgreSQL", 262, 861, 47, white, "Strong")
    text("Conversation history, job snapshots and cost records", 733, 857, 35, paper, "Body", 936)
  })
}
