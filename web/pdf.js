import './jspdf.umd.min.js'
import { amount } from './feed.js'

// A4 coordinates are in points. All type is embedded and remains searchable.
const left = 42,
  right = 553,
  width = right - left,
  bottom = 785
const ink = '#182539',
  muted = '#506078',
  line = '#dce3ec',
  paper = '#f2f5f9',
  white = '#ffffff'
const orange = '#bb3713',
  green = '#08745d',
  blue = '#2457ad',
  purple = '#6447b6'
const colors = {
  transfer: blue,
  swap: purple,
  bridge: orange,
  lp: green,
  contract: '#376884',
  failed: '#b72639',
  unverified: '#945209',
}
const pad = (n) => String(n).padStart(2, '0')
const clean = (s) =>
  String(s)
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[^\x20-\x7e\xa1-\xffŒœ–—‘’“”•…€]/gu, '?')

async function font(name) {
  const res = await fetch('/inter-' + name + '.ttf')
  if (!res.ok) throw new Error('Font unavailable')
  const bytes = new Uint8Array(await res.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}

// jsPDF draws in page coordinates. Record the logical reading order while
// drawing, then resolve page and link references when jsPDF assigns object IDs.
function readingOrder(pdf) {
  pdf.__private__.setPdfVersion('1.7')
  const { events, write, pdfEscape, newAdditionalObject, newObjectDeferred, newObjectDeferredBegin } =
    pdf.internal
  const pages = []
  let nested = false
  function tag(role, draw, actualText, link) {
    if (nested) return draw()
    const index = pdf.internal.getCurrentPageInfo().pageNumber - 1
    const entries = (pages[index] ??= [])
    if (role === 'Artifact') write('/Artifact BMC')
    else {
      const id = entries.length
      // Transfer rows use an explicit sentence so arrows have a spoken direction.
      const alt = actualText
        ? ' /Alt <FEFF' +
          clean(actualText)
            .split('')
            .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
            .join('') +
          '>'
        : ''
      entries.push({ role, id, link, alt })
      write(`/${role} << /MCID ${id} >> BDC`)
    }
    nested = true
    draw()
    nested = false
    write('EMC')
  }

  const ref = (id) => id + ' 0 R'
  let root
  let nextKey
  events.subscribe('putPage', ({ pageNumber, objId }) => {
    if (pageNumber === 1) nextKey = pages.length
    write('/StructParents ' + (pageNumber - 1) + ' /Tabs /S')
    const annotations = []
    for (const { link } of pages[pageNumber - 1]) {
      if (!link) continue
      const annotation = newAdditionalObject()
      link.key = nextKey++
      link.object = ref(annotation.objId)
      annotations.push(link.object)
      annotation.content = `<< /Type /Annot /Subtype /Link /P ${ref(objId)} /StructParent ${link.key}
      /Rect [${link.rect.join(' ')}] /Border [0 0 0] /Contents (${pdfEscape(link.label)})
      /A << /S /URI /URI (${pdfEscape(link.url)}) >> >>`
    }
    if (annotations.length) write('/Annots [' + annotations.join(' ') + ']')
  })
  events.subscribe('postPutResources', () => {
    const object = (id, value) => {
      newObjectDeferredBegin(id, true)
      write('<< ' + value + ' >>')
      write('endobj')
    }
    root = newObjectDeferred()
    const doc = newObjectDeferred()
    const children = []
    const parents = []
    for (const [index, entries] of pages.entries()) {
      const page = ref(pdf.internal.getPageInfo(index + 1).objId)
      const row = []
      for (const { role, id, link, alt } of entries) {
        const node = newObjectDeferred()
        row.push(ref(node))
        children.push(ref(node))
        if (link) parents[link.key] = ref(node)
        const kids = link ? `[${id} << /Type /OBJR /Obj ${link.object} >>]` : id
        object(node, `/Type /StructElem /S /${role} /P ${ref(doc)} /Pg ${page} /K ${kids}${alt}`)
      }
      parents[index] = '[' + row.join(' ') + ']'
    }
    object(doc, `/Type /StructElem /S /Document /P ${ref(root)} /K [${children.join(' ')}]`)
    const nums = parents.map((value, key) => key + ' ' + value).join(' ')
    object(
      root,
      `/Type /StructTreeRoot /K ${ref(doc)} /ParentTree << /Nums [${nums}] >> /ParentTreeNextKey ${nextKey}`
    )
  })
  events.subscribe('putCatalog', () => {
    write('/MarkInfo << /Marked true >> /StructTreeRoot ' + ref(root))
  })
  return tag
}

function drawing(pdf) {
  const tag = readingOrder(pdf)
  const artifact = (draw) => tag('Artifact', draw)
  function face(size, bold) {
    pdf.setFont('Inter', bold ? 'bold' : 'normal').setFontSize(size)
  }
  function text(s, x, y, size = 11, color = ink, bold = false, align = 'left') {
    face(size, bold)
    tag('P', () => pdf.setTextColor(color).text(clean(s), x, y, { align }))
  }
  function heading(level, ...args) {
    tag('H' + level, () => text(...args))
  }
  function wrap(s, max, size = 11, bold = false) {
    face(size, bold)
    return pdf.splitTextToSize(clean(s), max)
  }
  function fit(s, max, size) {
    face(size, false)
    return Math.min(size, (size * max) / pdf.getTextWidth(clean(s)))
  }
  function paragraph(s, x, y, max, size = 11, color = muted, leading = 16) {
    tag('P', () => {
      for (const row of wrap(s, max, size)) {
        text(row, x, y, size, color)
        y += leading
      }
    })
    return y
  }
  function rule(x1, y1, x2, y2, color = line, thickness = 0.8) {
    artifact(() => pdf.setDrawColor(color).setLineWidth(thickness).line(x1, y1, x2, y2))
  }
  function panel(x, y, w, h, fill = paper, r = 8) {
    artifact(() => pdf.setFillColor(fill).roundedRect(x, y, w, h, r, r, 'F'))
  }
  function link(label, url, x, y, size = 9) {
    if (!url) return text(label, x, y, size, muted)
    face(size, false)
    const top = pdf.internal.pageSize.getHeight() - y + size
    const rect = [x, top - size - 2, x + pdf.getTextWidth(clean(label)), top]
    tag('Link', () => text(label, x, y, size, blue), null, { label: clean(label), url, rect })
  }
  function arrow(x, y, end, color = muted) {
    rule(x, y, end - 2, y, color, 1.3)
    artifact(() => pdf.setFillColor(color).triangle(end - 5, y - 3, end - 5, y + 3, end, y, 'F'))
  }
  return { text, heading, tag, artifact, wrap, fit, paragraph, rule, panel, link, arrow, pdf }
}

function furniture(d, r) {
  const { pdf, text, rule } = d
  const pages = pdf.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i)
    d.artifact(() => {
      pdf.setLineCap('round').setLineJoin('round')
      pdf.setDrawColor('#f6552a').setLineWidth(2.6)
      pdf.lines(
        [
          [9, -17],
          [1, -1, 2, -1, 3, 0],
          [9, 17],
        ],
        left,
        45
      )
      pdf.lines(
        [
          [9, 0],
          [-4, 7],
          [-9, 0],
        ],
        left + 4,
        38
      )
      pdf.setFillColor('#f6552a').circle(left + 16, 45, 1.5, 'F')
      text('Ariadne', left + 29, 45, 16, ink, true)
      text('INVESTIGATION REPORT', right, 35, 9, ink, true, 'right')
      text(r.source, right, 49, 9.5, r.source === 'Practice exercise' ? orange : muted, false, 'right')
      rule(left, 63, right, 63)
      rule(left, 799, right, 799)
      text('Generated ' + r.generated + ' · ' + r.zone, left, 818, 9, muted)
      text(pad(i) + '  /  ' + pad(pages), right, 818, 10, ink, true, 'right')
    })
  }
}

function roninDiagram(d, route) {
  const { pdf, text, rule, panel } = d
  const center = (left + right) / 2
  const coins = (n, decimals) => amount(n.toString(), decimals)
  const ether = (n) => 'about ' + coins((n + 5000000000000000n) / 10000000000000000n, 2) + ' ETH'
  const node = (y, caption, amount, bg, fg) => {
    panel(center - 112, y, 224, 53, bg)
    text(caption, center, y + 18, 10, fg, false, 'center')
    text(amount, center, y + 38, 15, fg, true, 'center')
  }
  function fork(x, y, end, color) {
    rule(x, y, x, end - 3, color, 1.6)
    d.artifact(() => pdf.setFillColor(color).triangle(x - 4, end - 6, x + 4, end - 6, x, end, 'F'))
  }
  d.heading(2, 'Two paths lead back to the same account', left, 309, 15, ink, true)
  node(
    327,
    'Main account · amount split',
    coins(route.origin.raw, route.origin.decimals) + ' USDC',
    ink,
    white
  )
  rule(center, 380, center, 393, orange, 1.6)
  rule(164, 393, 431, 393, orange, 1.6)
  for (const [i, p] of route.paths.entries()) {
    const x = i ? 431 : 164
    fork(x, 393, 408, orange)
    panel(x - 122, 409, 244, 99, '#fff3ec')
    text('Account ' + 'AB'[i], x, 429, 11, orange, true, 'center')
    text(coins(p.sent, route.origin.decimals) + ' USDC', x, 449, 14, ink, true, 'center')
    text(p.swaps.length + ' swaps via ' + p.swaps[0].protocol, x, 467, 10, muted, false, 'center')
    rule(x - 89, 477, x + 89, 477, '#efd5c6')
    text(ether(p.returned) + ' returned', x, 496, 11, green, true, 'center')
    rule(x, 508, x, 521, green, 1.6)
  }
  rule(164, 521, 431, 521, green, 1.6)
  fork(center, 521, 536, green)
  const n = route.edges.filter((e) => e.depth === 2).length
  node(537, 'Main account · ' + n + ' returns', ether(route.returns), '#e2f5ef', green)
}

function overview(d, r) {
  const { text, paragraph, panel, rule, arrow, wrap } = d
  d.heading(2, 'Transactions by type', left, 309, 15, ink, true)
  text('Transaction count', right, 309, 9, muted, false, 'right')
  const rows = r.groups.slice().sort((a, b) => b.n - a.n)
  let y = 335
  for (const row of rows) {
    text(row.name, left, y, 10.5)
    panel(180, y - 9, 326, 10, paper, 3)
    const w = (326 * row.n) / r.steps.length
    panel(180, y - 9, w, 10, colors[row.type], Math.min(3, w / 2))
    text(row.n, right, y, 11, ink, true, 'right')
    y += 23
  }
  y += 7
  if (!r.moves.length) {
    rule(left, y, right, y)
    paragraph(
      'The timeline shows what the network recorded for each transaction, including failed attempts.',
      left,
      y + 26,
      width
    )
    return
  }
  const rowHeight = 36
  const max = Math.min(r.moves.length, Math.floor((601 - y - 16) / rowHeight))
  const title =
    max === r.moves.length ? (max === 1 ? 'Observed transfer' : 'Observed transfers') : 'First transfers'
  d.heading(2, title, left, y, 13, ink, true)
  y += 23
  let shown = 0
  const compact = (s, max) => (wrap(s, max, 10, true).length === 1 ? s : s.slice(0, 10) + '…')
  for (const step of r.steps) {
    for (const move of step.moves) {
      if (shown++ >= max) return
      rule(left, y - 8, right, y - 8)
      d.tag(
        'Figure',
        () => {
          text(pad(step.number), left, y + 12, 9, muted, true)
          text(compact(move.from, 115), 71, y + 12, 10, ink, true)
          arrow(191, y + 8, 213, orange)
          text(compact(move.to, 119), 225, y + 12, 10, ink, true)
          text(step.network + (step.type === 'unverified' ? ' · unverified' : ''), 71, y + 25, 8.5, muted)
          text(
            wrap(move.value, 197, 10, true).length > 1 ? 'See step ' + step.number : move.value,
            right,
            y + 12,
            10,
            blue,
            true,
            'right'
          )
        },
        `Step ${step.number}. ${move.from} sent ${move.value} to ${move.to} on ${step.network}.${step.type === 'unverified' ? ' Unverified.' : ''}`
      )
      y += rowHeight
    }
  }
}

function cover(d, r) {
  const { text, panel, paragraph, rule } = d
  text('SUMMARY', left, 90, 10, orange, true)
  text(r.dates, right, 90, 10, muted, true, 'right')
  d.heading(1, r.title, left, 124, 27, ink, true)
  text(r.networks.join('  ·  ') + (r.route ? '' : '   /   ' + r.subject), left, 147, 10.5, muted)
  paragraph(r.summary, left, 177, width, 12, ink, 17)
  panel(left, 238, width, 44)
  text(r.scope, left + 14, 265, 11, ink, true)
  const flag = r.partial
    ? 'Partial data'
    : r.filters.length
      ? 'Filters applied'
      : r.incident
        ? 'Historical selection'
        : 'Loaded feed'
  text(flag, right - 14, 265, 10, r.partial || r.filters.length ? orange : muted, true, 'right')
  if (r.route) roninDiagram(d, r.route)
  else overview(d, r)
  rule(left, 610, right, 610)
  d.heading(2, 'What the evidence shows', left, 638, 15, ink, true)
  const takeaway = r.route
    ? 'The ETH returned to the account that received both withdrawals. This does not show that the victims were repaid. The archive cannot establish the final loss.'
    : r.partial
      ? 'Some transactions may be missing. See the limitations and warnings at the end of the report.'
      : r.finding ||
        'The same funds can move several times. Adding all transfers would not give the balance of an account.'
  const y = paragraph(takeaway, left, 662, width, 11.5, ink, 16)
  paragraph(
    r.route
      ? 'ETH is the currency of Ethereum. USDC aims to track the US dollar. These amounts use different units and cannot be added together. The ETH totals above are rounded.'
      : 'An address is a public reference. It can represent a wallet or a program. Its activity alone cannot identify who controls it.',
    left,
    y + 7,
    width,
    10.5
  )
  rule(left, 753, right, 753)
  text('Next', left, 774, 10, orange, true)
  text('Transaction timeline   /   Reading guide and sources', left + 61, 774, 10, muted)
}

function section(d, title, caption) {
  d.pdf.addPage()
  d.heading(2, title, left, 98, 21, ink, true)
  d.text(caption, left, 119, 10, muted)
}

// Measure the same rows that we draw. Keep a normal step together and repeat
// its heading when a single transaction needs more than a page.
function timeline(d, r) {
  const { pdf, text, rule, link, arrow, wrap, fit } = d
  const top = 143,
    body = 82,
    available = bottom - top
  const sheets = [[]]
  let used = 0
  for (const s of r.steps) {
    const rows = []
    const color = colors[s.type]
    function lines(content, size, fg, weight = false, leading = 14) {
      for (const row of wrap(content, right - body, size, weight))
        rows.push({
          height: leading,
          draw: (y) => text(row, body, y + size, size, fg, weight),
        })
    }
    const headings = wrap(s.title, right - body, 12, true)
    const header = 23 + 15 * headings.length
    for (const note of s.notes) lines(note, 10, muted)
    for (const m of s.moves) {
      const sender = wrap(m.from, 118, 10)
      const recipient = wrap(m.to, 116, 10)
      const value = wrap(m.value, 197, 10, true)
      rows.push({
        height: 14 * Math.max(value.length, sender.length, recipient.length) + 5,
        draw(y) {
          d.tag(
            'Figure',
            () => {
              sender.forEach((v, i) => text(v, body, y + 12 + i * 14, 10))
              arrow(207, y + 8, 226, color)
              recipient.forEach((v, i) => text(v, 234, y + 12 + i * 14, 10))
              value.forEach((v, i) => text(v, right, y + 12 + i * 14, 10, ink, true, 'right'))
            },
            `${m.from} sent ${m.value} to ${m.to}.`
          )
        },
      })
      if (m.ceiling) lines('Maximum amount attributable to this path · ' + m.ceiling, 9.5, orange)
    }
    lines(s.meta, 9, muted, false, 14)
    rows.push({
      height: 14,
      draw(y) {
        text(s.url ? 'Verify online' : 'Reference', body, y + 10, 8.5, s.url ? blue : muted, true)
        const x = body + 80
        link(s.hash, s.url, x, y + 10, fit(s.hash, right - x, 8.5))
      },
    })
    let i = 0
    while (i < rows.length) {
      const start = i
      let height = header + 18
      while (i < rows.length && height + rows[i].height <= available) height += rows[i++].height
      if (i === start) throw new Error('Row too long for one page')
      if (used + height > available) {
        sheets.push([])
        used = 0
      }
      sheets.at(-1).push({ s, color, headings, height, rows: rows.slice(start, i), continued: start > 0 })
      used += height
    }
  }
  let end
  for (const sheet of sheets) {
    const first = sheet[0].s.number,
      last = sheet.at(-1).s.number
    const range = first === last ? 'Step ' + first : 'Steps ' + first + ' to ' + last
    section(d, 'Transaction timeline', range + '   /   Local time · ' + r.zone)
    const spacing = Math.min(20, (available - sheet.reduce((sum, o) => sum + o.height, 0)) / sheet.length)
    let topY = top
    sheet.forEach(({ s, color, headings, height, rows, continued }, index) => {
      let y = topY
      topY += height + spacing
      if (index < sheet.length - 1) {
        rule(55, y + 9, 55, topY + 9, line, 1.3)
        rule(body, topY - 11, right, topY - 11)
      }
      d.artifact(() => pdf.setFillColor(color).circle(55, y + 8, 12, 'F'))
      text(pad(s.number), 55, y + 11, s.number > 99 ? 7 : 9.5, white, true, 'center')
      text(s.time + '   /   ' + s.network + (continued ? '   /   continued' : ''), body, y + 9, 10, muted)
      const status = s.type === 'failed' ? 'Failed' : s.type === 'unverified' ? 'Unverified' : 'Confirmed'
      text(status, right, y + 9, 9, status === 'Confirmed' ? green : color, true, 'right')
      y += 16
      d.tag('H3', () => {
        for (const title of headings) {
          text(title, body, y + 12, 12, ink, true)
          y += 15
        }
      })
      y += 7
      for (const row of rows) {
        row.draw(y)
        y += row.height
      }
      end = y
    })
  }
  return end
}

function references(d, r, end) {
  const { text, wrap, rule, link } = d
  let y = 0
  function page() {
    section(d, 'Reading guide and sources', r.title + '   /   ' + r.dates)
    y = 148
  }
  function ensure(height) {
    if (y + height > bottom) page()
  }
  function heading(label) {
    ensure(61)
    d.heading(3, label, left, y, 13, ink, true)
    y += 20
  }
  function note(label) {
    for (const row of wrap(label, width, 10)) {
      ensure(14)
      text(row, left, y, 10, muted)
      y += 14
    }
    y += 5
  }
  if (end < 365) {
    rule(left, end + 17, right, end + 17)
    d.heading(2, 'Reading guide and sources', left, end + 50, 18, ink, true)
    y = end + 79
  } else page()
  heading(r.targets.length > 1 ? 'Search path' : 'Starting point')
  r.targets.forEach((target, i) => {
    ensure(19)
    const row = (r.targets.length > 1 ? pad(i + 1) + '   ' : '') + target
    text(row, left, y, d.fit(row, width, 10), muted)
    y += 19
  })
  if (r.filters.length) note('Selection · ' + r.filters.join('  /  '))
  y += 7
  heading('How to read these results')
  note(
    'Each step is one transaction. Arrows point from sender to recipient. A single transaction can contain several transfers. Fees are shown separately when known.'
  )
  if (r.route)
    note(
      'The five transfers back to the main account total ' +
        amount(r.route.returns.toString(), 18) +
        ' ETH. Both intermediate accounts also received 1 ETH each. The amounts sent back may include funds already held.'
    )
  if (r.groups.some((g) => g.type === 'lp'))
    note(
      'A liquidity pool holds funds that people deposit together so that others can exchange one asset for another.'
    )
  if (r.groups.some((g) => g.type === 'bridge') && !r.route)
    note(
      'A bridge moves funds between two networks. The departure and arrival may appear in separate transactions.'
    )
  if (r.groups.some((g) => g.type === 'contract'))
    note(
      'A program runs a set of rules automatically. Calling a program such as a smart contract does not always move funds.'
    )
  for (const label of r.notes) note(label)
  if (r.incident) {
    ensure(18)
    link('Read the analysis by ' + r.incident.publisher, r.incident.source, left, y, 10)
    if (r.route) {
      link('ETH on Ethereum.org', 'https://ethereum.org/en/what-is-ether/', 237, y, 10)
      link('USDC on Circle.com', 'https://www.circle.com/usdc', 397, y, 10)
    }
    y += 19
  }
  if (!r.entries.length) return
  y += 9
  heading('Address directory')
  note('Short labels make the report easier to read. They do not identify the owners.')
  for (const entry of r.entries) {
    const lines = wrap(entry.title, 156, 10, true)
    const h = Math.max(39, lines.length * 13 + 25)
    if (y + h > bottom) {
      page()
      heading('Address directory · continued')
    }
    rule(left, y, right, y)
    lines.forEach((v, i) => text(v, left, y + 14 + i * 13, 10, ink, true))
    text(entry.type, left, y + 27 + (lines.length - 1) * 13, 9, muted)
    text(entry.network, 210, y + 14, 9, muted)
    link(entry.address, entry.url, 210, y + 27, 9.3)
    y += h
  }
}

export async function createPdf(report) {
  const [regular, bold] = await Promise.all([font('regular'), font('bold')])
  const pdf = new globalThis.jspdf.jsPDF({
    unit: 'pt',
    format: 'a4',
    compress: true,
    putOnlyUsedFonts: true,
    floatPrecision: 3,
  })
  for (const [style, data] of [
    ['normal', regular],
    ['bold', bold],
  ]) {
    const name = 'Inter-' + style + '.ttf'
    pdf.addFileToVFS(name, data)
    pdf.addFont(name, 'Inter', style)
  }
  pdf.setLanguage('en-US')
  pdf.setProperties({
    title: 'Ariadne · ' + report.title,
    subject: 'Investigation report',
    author: 'Ariadne',
  })
  const d = drawing(pdf)
  cover(d, report)
  const end = timeline(d, report)
  references(d, report, end)
  furniture(d, report)
  return pdf
}
