// Bun: append the scalability views to the saved workbook. Pass an output
// path followed by --atlas to regenerate every SVG, including the demo.
// These path symbols use a 24 × 24 grid. Icons travel inside the workbook.
const symbols = {
  chat: 'M4 3H20Q22 3 22 5V15Q22 17 20 17H10L4 22V17Q2 17 2 15V5Q2 3 4 3ZM7 8H17M7 12H13',
  agent:
    'M12 2V6M10 2H14M5 6H19Q21 6 21 8V18Q21 20 19 20H5Q3 20 3 18V8Q3 6 5 6ZM8 11V13M16 11V13M9 16H15M1 11V15M23 11V15',
  db: 'M3 6C3 1 21 1 21 6S3 11 3 6V18C3 23 21 23 21 18V6M3 12C3 17 21 17 21 12',
  book: 'M12 6Q7 2 2 4V19Q7 17 12 21Q17 17 22 19V4Q17 2 12 6V21',
  jobs: 'M2 7H22V21H2ZM8 7V4Q8 3 9 3H15Q16 3 16 4V7M2 12Q12 16 22 12M12 13V16',
  learn: 'M1 8L12 3L23 8L12 13ZM5 10V17Q12 22 19 17V10M22 9V16',
  check: 'M12 2L21 5V11Q21 18 12 22Q3 18 3 11V5ZM8 11L11 14L16 9',
  chart: 'M3 2V21H22M8 16V10M13 16V5M18 16V8',
  user: 'M8 7A4 4 0 1 0 16 7A4 4 0 1 0 8 7M4 21V19C4 12 20 12 20 19V21Z',
  model: 'M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2ZM19 2V7M16.5 4.5H21.5',
  web: 'M2 4H22V20H2ZM2 9H22M6 6.5H7M10 6.5H11',
  server: 'M2 3H22V10H2ZM2 14H22V21H2ZM6 6.5H7M6 17.5H7M14 6.5H18M14 17.5H18',
  file: 'M5 2H14L20 8V22H5ZM14 2V8H20M9 12H16M9 16H16',
  search: 'M2 10A8 8 0 1 0 18 10A8 8 0 1 0 2 10M16 16L22 22',
  filter: 'M2 4H22L15 12V19L9 22V12Z',
  rank: 'M4 6H20M4 12H15M4 18H10',
  alert: 'M12 2L23 21H1ZM12 9V14M12 17V18',
  time: 'M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12M12 6V12L16 15',
  lock: 'M4 10H20V22H4ZM7 10V7A5 5 0 0 1 17 7V10M12 15V17',
  link: 'M9 15L15 9M10 6L12 4C18 -2 26 6 20 12L17 15M7 9L4 12C-2 18 6 26 12 20L14 18',
  rate: 'M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12M7 10H8M16 10H17M8 15Q12 19 16 15',
  cost: 'M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12M12 5V19M16 8H10C6 8 6 12 10 12H14C18 12 18 16 14 16H8',
  upload: 'M12 16V2M6 8L12 2L18 8M3 15V21H21V15',
} as const

// A symbol is assigned to each primary card in SVG document order.
export const pages: [string, (keyof typeof symbols)[]][] = [
  ['Agent flow', ['chat', 'agent', 'db', 'book', 'jobs', 'learn', 'check', 'chart']],
  ['System context', ['user', 'chart', 'agent', 'book', 'jobs', 'model']],
  [
    'High-level architecture',
    ['web', 'db', 'server', 'link', 'agent', 'db', 'model', 'jobs', 'book'],
  ],
  ['Components', ['lock', 'agent', 'search', 'file', 'jobs', 'filter', 'learn', 'check', 'db']],
  ['Knowledge sequence', ['user', 'agent', 'db', 'model']],
  ['Job search sequence', ['user', 'agent', 'model', 'jobs', 'db']],
  ['Match decisions', ['jobs', 'filter', 'rank', 'alert', 'search', 'check']],
  ['Chat walkthrough', ['agent']],
  ['Data model', ['user', 'chat', 'file', 'book', 'chat', 'jobs', 'link', 'model', 'rate']],
  ['Turn states', ['chat', 'time', 'check', 'lock', 'alert', 'search']],
  ['Feedback', ['chat', 'rate', 'model', 'chart']],
  ['Cost accounting', ['model', 'cost', 'chart']],
  ['Privacy', ['user', 'alert', 'file', 'lock', 'link', 'chart']],
  ['Deployment', ['web', 'server', 'db', 'upload', 'lock', 'link']],
  ['Evaluation', ['file', 'rank', 'filter', 'search', 'chart']],
  ['Demo timeline', ['user', 'book', 'upload', 'learn', 'rate', 'agent']],
  ['Agent capacity', ['filter', 'agent', 'model', 'time', 'rate', 'db']],
  ['Capacity test', ['user', 'time', 'chart']],
]

export const icon = (name: keyof typeof symbols, color: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24"><path fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="${symbols[name]}"/></svg>`,
  ).toString('base64')

type Point = { x: number; y: number }
type Bounds = Point & { w: number; h: number }
type Item = Bounds & {
  id: string
  tag: string
  attr: Record<string, string>
  text: string
  pts: Point[]
  arrow: boolean
}
const inside = (p: Point, r: Bounds, gap = 0) =>
  p.x >= r.x - gap && p.y >= r.y - gap && p.x <= r.x + r.w + gap && p.y <= r.y + r.h + gap
const near = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) < 0.01
const last = <T>(a: T[]) => a[a.length - 1]
const norm = (n: number) => +n.toFixed(5)
const num = (n: number) => String(n).padStart(2, '0')

// The atlas has a deliberately small SVG vocabulary. Preserve its XML-escaped text.
export const readLayout = (svg: string, page: number) => {
  const items: Item[] = []
  if (!svg.includes('viewBox="0 0 1600 1000"') || /<(path|image|g|circle|use)\b/.test(svg))
    throw Error('Expected an original 1600 × 1000 atlas diagram')
  for (const [, tag, props, text] of svg.matchAll(
    /<(rect|text|polyline)\s+([^>]*?)(?:\/>|>([^<]*)<\/text>)/g,
  )) {
    const attr = Object.fromEntries(
      [...props.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]),
    )
    const pts: Point[] =
      attr.points
        ?.trim()
        .split(/\s+/)
        .map((pair) => {
          const [x, y] = pair.split(',').map(Number)
          return { x, y }
        }) ?? []
    const prev = last(items)
    if (pts.length === 3 && prev?.pts.length && near(pts[1], last(prev.pts))) {
      prev.arrow = true
      continue
    }
    items.push({
      tag,
      attr,
      text: text ?? '',
      pts,
      arrow: false,
      id: 'p' + page + 'n' + items.length,
      x: +attr.x || 0,
      y: +attr.y || 0,
      w: +attr.width || 0,
      h: +attr.height || 0,
    })
  }
  const sequence = page === 5 || page === 6
  const cards = items.filter(
    (i) =>
      i.tag === 'rect' &&
      i.y > 200 &&
      i.y < 832 &&
      (sequence
        ? i.h === 58
        : page === 16
          ? i.w === 24
          : page === 8
            ? i.h === 676
            : i.w > 200 && i.w < 1000 && i.h >= 88),
  )
  const names = pages[page - 1][1]
  if (cards.length !== names.length)
    throw Error(`Page ${page} has ${cards.length} cards for ${names.length} icons`)
  return { items, cards, sequence }
}

export const sources = async (dir: string) =>
  (await Array.fromAsync(new Bun.Glob('*.svg').scan(dir + '/diagrams'))).sort().map((file, i) => {
    if (!file.startsWith(num(i + 1) + '-')) throw Error('Unexpected diagram order at ' + file)
    return dir + '/diagrams/' + file
  })

const attrs = (p: Point) => `x="${norm(p.x)}" y="${norm(p.y)}"`
const vertex = (id: string, parent: string, r: Bounds, style: string, value = '') =>
  `<mxCell id="${id}" parent="${parent}" vertex="1" value="${value}" style="${style}"><mxGeometry ${attrs(r)} width="${norm(r.w)}" height="${norm(r.h)}" as="geometry"/></mxCell>`

// Source SVG baselines become centered, single-line editable text cells.
const label = (item: Item, offset: Point) => {
  const a = item.attr,
    z = +a['font-size'],
    mono = a['font-family'] === 'Menlo'
  const align = ({ start: 'left', middle: 'center', end: 'right' } as Record<string, string>)[
    a['text-anchor']
  ]
  const w = Math.min(
    item.text.length * z * (mono ? 0.62 : 0.56) + 5,
    align === 'center'
      ? 2 * Math.min(item.x, 1600 - item.x)
      : align === 'left'
        ? 1600 - item.x
        : item.x,
  )
  const x = item.x - (align === 'center' ? w / 2 : align === 'right' ? w : 0)
  const bounds = { x: x - offset.x, y: item.y - offset.y - z * 1.01, w, h: z * 1.3 }
  const style = `text;html=0;strokeColor=none;fillColor=none;align=${align};verticalAlign=middle;spacing=0;fontFamily=${mono ? 'Courier New' : 'Arial'};fontColor=${a.fill};fontSize=${z};fontStyle=${a['font-weight'] === '700' ? 1 : 0};`
  return { bounds, style }
}

const root = { id: '1', x: 0, y: 0, w: 1600, h: 1000 }
const shapes = (page: number, layout: ReturnType<typeof readLayout>) => {
  const { items, cards, sequence } = layout
  const ordered = [...cards].sort((a, b) => a.w * a.h - b.w * b.h)
  const layers: string[] = []
  const icons: string[] = []
  for (const i of items) {
    if (i.tag === 'polyline' || i.w === 1600) continue
    const parent =
      ordered.find((c) => c !== i && inside(i, c) && inside({ x: i.x + i.w, y: i.y + i.h }, c)) ??
      root
    if (i.tag === 'text') {
      const { bounds, style } = label(i, parent)
      layers.push(vertex(i.id, parent.id, bounds, style, i.text))
      continue
    }
    const idx = cards.indexOf(i)
    const local = { x: i.x - parent.x, y: i.y - parent.y, w: i.w, h: i.h }
    if (idx >= 0) {
      layers.push(vertex(i.id, parent.id, { ...local, h: sequence ? 803 - i.y : i.h }, 'group;'))
      const dark = ['#112F3B', '#006F62'].includes(i.attr.fill) || page === 9 || page === 8
      const color = dark
        ? '#9BFFDA'
        : i.attr.fill === '#FFF0DB'
          ? '#995514'
          : i.attr.fill === '#E9EFFD'
            ? '#3559AD'
            : '#006F62'
      const size = page === 16 ? 25 : sequence ? 27 : page === 9 ? 29 : 32
      const pos = {
        x: page === 16 ? 0 : sequence ? 14 : page === 8 ? 232 : i.w - size - 16,
        y: page === 16 ? 0 : sequence ? 15 : page === 8 ? 20 : page === 9 ? 9 : 10,
        w: size,
        h: size,
      }
      const name = pages[page - 1][1][idx]
      const image = icon(name, page === 16 ? '#006F62' : color)
      icons.push(
        vertex(
          i.id + '-' + name,
          i.id,
          pos,
          'shape=image;aspect=fixed;imageAspect=1;image=data:image/svg+xml,' + image + ';',
        ),
      )
      if (page === 16) continue
      if (sequence)
        layers.push(
          vertex(
            i.id + '-line',
            i.id,
            { x: i.w / 2 - 1, y: i.h, w: 2, h: 803 - i.y - i.h },
            'shape=line;direction=south;strokeWidth=2;strokeColor=#B8CBD0;dashed=1;',
          ),
        )
    }
    const a = i.attr
    const style = `rounded=${+a.rx ? 1 : 0};absoluteArcSize=1;arcSize=${+a.rx * 2};fillColor=${a.fill};strokeColor=${a.stroke};strokeWidth=${a['stroke-width']};`
    layers.push(
      idx < 0
        ? vertex(i.id, parent.id, local, style)
        : vertex(i.id + '-body', i.id, { ...local, x: 0, y: 0 }, style),
    )
  }
  return layers.concat(icons)
}

export const renderCards = (page: number, svg: string) =>
  shapes(page, readLayout(svg, page)).join('\n')

// Connector ends attach to real card groups. A shared branch has a small
// junction at its endpoint. Sequence messages attach along the actor lifeline.
// Split shared rails at every branch. This gives all incident connectors
// the same movable junction rather than just overlapping line segments.
const branches = (lines: Item[]) => {
  const ends = lines.flatMap((l) => [l.pts[0], last(l.pts)])
  return lines.flatMap((line) => {
    if (+line.attr['stroke-width'] <= 2) return [line]
    const parts: Item[] = []
    let pts = [line.pts[0]]
    const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
    for (const b of line.pts.slice(1)) {
      const a = last(pts)
      const stops = ends
        .filter(
          (p) =>
            !near(p, a) &&
            !near(p, b) &&
            Math.abs(distance(a, b) - distance(a, p) - distance(p, b)) < 0.001,
        )
        .sort((p, q) => distance(a, p) - distance(a, q))
      for (const p of [...stops, b]) {
        if (near(p, last(pts))) continue
        pts.push(p)
        if (!near(p, last(line.pts)) && ends.some((q) => near(p, q))) {
          parts.push({ ...line, pts, arrow: false, id: line.id + 'part' + parts.length })
          pts = [p]
        }
      }
    }
    return [...parts, { ...line, pts }]
  })
}

const wires = (page: number, { items, cards, sequence }: ReturnType<typeof readLayout>) => {
  const nodes = new Map<string, Bounds & { id: string }>()
  const ordered = [...cards].sort((a, b) => a.w * a.h - b.w * b.h)
  const terminal = (p: Point) => {
    if (sequence) {
      const actor = cards.find((c) => Math.abs(c.x + c.w / 2 - p.x) < 1)
      if (actor) return { ...actor, h: 803 - actor.y }
    }
    const card = ordered.find((c) => inside(p, c, 3) && !inside(p, c, -3))
    if (card) return card
    const id = `p${page}-joint-${p.x}-${p.y}`
    if (!nodes.has(id)) nodes.set(id, { id, x: p.x - 1.5, y: p.y - 1.5, w: 3, h: 3 })
    return nodes.get(id)!
  }
  const pin = (p: Point, c: Bounds, key: string) => {
    const unit = (v: number) => norm(Math.max(0, Math.min(1, v)))
    return `${key}X=${unit((p.x - c.x) / c.w)};${key}Y=${unit((p.y - c.y) / c.h)};${key}Perimeter=0;`
  }
  const edges: string[] = []
  const lines = items
    .filter((i) => i.tag === 'polyline')
    .flatMap((i) => {
      if (page !== 16 || i.pts[0].x !== 271) return [i]
      return cards.slice(1).map((card, k) => ({
        ...i,
        id: i.id + 'link' + k,
        pts: [
          { x: 271, y: cards[k].y + 24 },
          { x: 271, y: card.y },
        ],
      }))
    })
  for (const i of branches(lines)) {
    const { pts, attr: a } = i,
      start = pts[0],
      end = last(pts)
    if (sequence && start.y === 287 && end.y === 803) continue
    const connect = i.arrow || +a['stroke-width'] > 2
    let style = `edgeStyle=none;noEdgeStyle=1;rounded=0;strokeColor=${a.stroke};strokeWidth=${a['stroke-width']};dashed=${a['stroke-dasharray'] ? 1 : 0};startArrow=none;endArrow=${i.arrow ? 'open' : 'none'};endSize=8;`
    let refs = ''
    if (connect) {
      const from = terminal(start),
        to = terminal(end)
      style += pin(start, from, 'exit') + pin(end, to, 'entry')
      refs = ` source="${from.id}" target="${to.id}"`
    }
    const points = pts
      .slice(1, -1)
      .map((p) => `<mxPoint ${attrs(p)}/>`)
      .join('')
    const geo = `<mxPoint ${attrs(start)} as="sourcePoint"/><mxPoint ${attrs(end)} as="targetPoint"/>`
    edges.push(
      `<mxCell id="${i.id}" parent="1" edge="1"${refs} style="${style}"><mxGeometry relative="1" as="geometry">${geo}${points ? '<Array as="points">' + points + '</Array>' : ''}</mxGeometry></mxCell>`,
    )
  }
  return [...nodes.values()]
    .map((n) => vertex(n.id, '1', n, 'ellipse;fillColor=#405E6B;strokeColor=none;'))
    .concat(edges)
}

export const generateDrawio = async (dir = import.meta.dir, atlas = false) => {
  const list = await sources(dir)
  if (list.length !== pages.length) throw Error(`Expected ${pages.length} source diagrams`)
  const tabs = await Promise.all(
    list.map(async (file, i) => {
      const page = i + 1,
        layout = readLayout(await Bun.file(file).text(), page)
      const cells = [...shapes(page, layout), ...wires(page, layout)]
      return `<diagram id="alumnx-${num(page)}" name="${num(page)} ${pages[i][0]}">
<mxGraphModel grid="0" guides="1" connect="1" arrows="1" page="1" pageScale="1" pageWidth="1600" pageHeight="1000" background="#F8FAF8">
<root><mxCell id="0"/><mxCell id="1" parent="0"/>
${cells.join('\n')}
</root></mxGraphModel></diagram>`
    }),
  )
  if (!atlas) {
    const saved = await Bun.file(dir + '/Alumnx-Career-Copilot.drawio').text()
    const count = (saved.match(/<diagram\s/g) ?? []).length
    if (!count || !saved.includes('</mxfile>') || /id="alumnx-(17|18)"/.test(saved))
      throw Error('Expected a valid base workbook without the scalability views')
    return saved
      .replace(/(<mxfile\b[^>]*\bpages=")\d+"/, `$1${count + 2}"`)
      .replace('</mxfile>', tabs.slice(16).join('\n') + '\n</mxfile>')
  }
  return `<mxfile host="app.diagrams.net" compressed="false" pages="${tabs.length}">\n${tabs.join('\n')}\n</mxfile>\n`
}

if (import.meta.main) {
  const output = Bun.argv[2] ?? import.meta.dir + '/Alumnx-Scalability.drawio'
  const xml = await generateDrawio(import.meta.dir, Bun.argv[3] === '--atlas')
  await Bun.write(output, xml)
  console.log(`Wrote ${xml.match(/<diagram\s/g)?.length} pages to ${output}`)
}
