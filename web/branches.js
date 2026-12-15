import { avatar, icon, esc, short, flowBadge, flowPath, flowHint, roleTag } from './graphics.js'
import { amount, date, day, clock, networkLabel, copy, txId, chronological } from './feed.js'

// One node per (step, address). The same address can appear again in a cycle.
function columns(edges, root, limit) {
  const cols = [new Map([[root, BigInt(limit)]]), new Map(), new Map()]
  for (const e of edges) {
    const col = cols[e.depth]
    col.set(e.to, (col.get(e.to) || 0n) + BigInt(e.amount))
  }
  return cols
}

// A numbered arrow can represent several transfers and several transactions.
// Both orientations share the same groups and numbers.
function groupRoutes(edges, chain, token, scope = 'Trace') {
  const routes = new Map()
  for (const e of [...edges].sort((a, b) => chronological(a.tx || a, b.tx || b))) {
    const { depth, from, to } = e
    const key = depth + from + to
    if (!routes.has(key))
      routes.set(key, {
        depth,
        scope,
        from,
        to,
        chain,
        flow: depth === 1 ? 'out' : 'in',
        weight: 0n,
        txs: new Map(),
        number: routes.size + 1,
      })
    const link = routes.get(key)
    link.weight += BigInt(e.amount)
    const tx = e.tx || { ...e, chain }
    const id = txId(tx)
    if (!link.txs.has(id)) link.txs.set(id, { ...tx, moves: [] })
    // Keep the observed amount separate from the allocated amount on the path.
    link.txs
      .get(id)
      .moves.push(e.tx ? e : { ...e, token: token.token, symbol: token.symbol, decimals: token.decimals })
  }
  return [...routes.values()]
}

function chart(data, cols, token, links, mobile, roleFor) {
  const maxRows = Math.max(...cols.map((c) => c.size))
  const lanes = Math.max(...[1, 2].map((depth) => links.filter((l) => l.depth === depth).length))
  // With just two columns a left-to-right layout also fits narrow screens.
  const pair = !cols[2].size
  const vertical = mobile && !pair
  const width = vertical ? Math.max(300, 150 * maxRows, lanes * 46) : 820
  const height = vertical ? 454 : Math.max(pair ? 178 : 264, 120 * maxRows, lanes * 40)
  const margin = pair ? 178 : 98
  const points = cols.map(
    (col, i) =>
      new Map(
        [...col.keys()].map((address, k) => {
          const step = pair ? i : i / 2
          const ratio = (k + 0.5) / col.size
          return [
            address,
            vertical
              ? [width * ratio, 58 + (height - 116) * step]
              : [margin + (width - 2 * margin) * step, height * ratio],
          ]
        })
      )
  )
  const total = Number([...cols[0].values()][0])
  // Give crossing paths distinct midpoints so their buttons never overlap.
  const axis = vertical ? 0 : 1
  const markers = new Map()
  for (const depth of [1, 2]) {
    const group = links.filter((l) => l.depth === depth)
    const mid = (l) => (points[depth - 1].get(l.from)[axis] + points[depth].get(l.to)[axis]) / 2
    const gap = vertical ? 46 : 40
    const size = vertical ? width : height
    let min = gap / 2
    group
      .sort((a, b) => mid(a) - mid(b))
      .forEach((l, i) => {
        const position = Math.min(size - gap * (group.length - i - 0.5), Math.max(min, mid(l)))
        markers.set(l, position)
        min = position + gap
      })
  }
  const badges = []
  const lines = links
    .map((link) => {
      const { depth, from, to, weight } = link
      const [x, y] = points[depth - 1].get(from)
      const [a, b] = points[depth].get(to)
      const mx = vertical ? markers.get(link) : (x + a) / 2
      const my = vertical ? (y + b) / 2 : markers.get(link)
      const dx = (a - x) / 3,
        dy = (b - y) / 3
      const path = vertical
        ? `M${x} ${y}C${x} ${y + dy} ${mx} ${my - dy / 2} ${mx} ${my}S${a} ${b - dy} ${a} ${b}`
        : `M${x} ${y}C${x + dx} ${y} ${mx - dx / 2} ${my} ${mx} ${my}S${a - dx} ${b} ${a} ${b}`
      const base = depth === 2 && data.returns ? Number(data.returns) : total
      const thickness = 4 + Math.sqrt(Number(weight) / base) * (mobile ? 13 : 25)
      badges.push(
        flowBadge(link, { x: (100 * mx) / width, y: (100 * my) / height, angle: vertical ? 90 : 0 })
      )
      return flowPath(link, path, thickness)
    })
    .join('')
  const boxes = cols
    .map((col, i) =>
      [...col]
        .map(([address, raw]) => {
          const [x, y] = points[i].get(address)
          const displayed = i === 2 && data.returns ? { decimals: 18, symbol: 'ETH' } : token
          const full = amount(raw.toString(), displayed.decimals) + ' ' + esc(displayed.symbol)
          const text = compact(raw, displayed)
          return `<button type="button" class="branch-box level-${i}" data-do="node" data-chain="${links[0].chain}" data-value="${address}" title="Open feed for ${address}" style="top:${(100 * y) / height}%;left:${(100 * x) / width}%">
      <span>${avatar(address, 19)} ${short(address)}</span>
      <b title="${full}">${text}</b>${roleTag(roleFor(address, links[0].chain), true)}</button>`
        })
        .join('')
    )
    .join('')
  const minWidth = pair ? 0 : mobile ? Math.max(136 * maxRows, lanes * 40) : 680
  return `<div class="branch-board ${mobile ? 'vertical' : 'horizontal'} ${pair ? 'pair' : ''}" style="min-width:${minWidth}px;height:${height}px">
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${badges.join('')}${boxes}</div>`
}

const ether = (raw) => '≈ ' + amount(((raw + 50000000000000n) / 100000000000000n).toString(), 4) + ' ETH'
function compact(raw, m) {
  if (m.decimals == null) return amount(raw.toString(), null)
  const symbol = esc(m.symbol)
  for (const [power, unit] of [
    [9, 'B'],
    [6, 'M'],
  ]) {
    const scale = 10n ** BigInt(power + m.decimals)
    if (raw >= scale) {
      const scaled = (raw * 100n + scale / 2n) / scale
      return (scaled * scale === raw * 100n ? '' : '≈ ') + amount(scaled.toString(), 2) + unit + ' ' + symbol
    }
  }
  const text = amount(raw.toString(), m.decimals)
  if (text.length < 10) return text + ' ' + symbol
  if (m.decimals > 2) {
    const scale = 10n ** BigInt(m.decimals - 2)
    const rounded = (raw + scale / 2n) / scale
    return (rounded ? '≈ ' + amount(rounded.toString(), 2) : '&lt; 0.01') + ' ' + symbol
  }
  return text + ' ' + symbol
}

// This is an observed sequence from one documented incident, independent of
// the same-asset allocation model. Never add amounts across the two units.
export function roninPath(items, c) {
  const origin = items.find((t) => t.hash === c.focus).moves[0]
  const rows = items.flatMap((t) => t.moves.map((m) => ({ ...m, tx: t })))
  const sends = rows.filter((m) => m.from === c.wallet && m.token === origin.token)
  const branches = [...new Set(sends.map((m) => m.to))]
  const received = rows.filter((m) => m.to === c.wallet && branches.includes(m.from) && !m.token)
  const sum = (moves) => moves.reduce((s, m) => s + BigInt(m.raw), 0n)
  const paths = branches.map((address) => {
    const swaps = items.filter((t) => t.caller === address && t.actions.some((op) => op.kind === 'swap'))
    const outgoing = received.filter((m) => m.from === address)
    const input = sends.filter((m) => m.to === address)
    const txs = [...input.map((m) => m.tx), ...swaps, ...outgoing.map((m) => m.tx)].sort(chronological)
    return { address, swaps, txs, sent: sum(input), returned: sum(outgoing) }
  })
  const data = {
    origin,
    paths,
    returns: sum(received),
    edges: [
      ...sends.map((m) => ({ ...m, depth: 1, amount: m.raw })),
      ...received.map((m) => ({ ...m, depth: 2, amount: m.raw })),
    ],
  }
  return data
}

export function roninView(items, c, roleFor) {
  const data = roninPath(items, c)
  const { origin } = data
  const cols = columns(data.edges, c.wallet, origin.raw)
  const links = groupRoutes(data.edges, 1, origin, 'Case')
  const lists = data.paths.map(({ address, swaps, txs, returned }) => {
    return `<details class="evidence"><summary>${avatar(address, 19)} ${short(address)} · ${swaps.length} swaps via ${esc(swaps[0].protocol)} · ${ether(returned)} returned</summary>
    ${txs
      .map(
        (tx) => `<div class="flow-line"><div>${clock(date(tx))} · ${short(tx.hash)} ${copy(tx.hash)}
      <small>${tx.moves.length > 1 ? 'Swap' : tx.moves[0].from === address ? 'ETH sent back' : 'USDC received'}</small></div>
      <div>${tx.moves.map((m) => amount(m.raw, m.decimals) + ' ' + esc(m.symbol)).join(' → ')}</div>
      <a href="https://etherscan.io/tx/${tx.hash}" target="_blank" rel="noreferrer" aria-label="Check on Etherscan">${icon('external', 16)}</a></div>`
      )
      .join('')}</details>`
  })
  const html = `<p>On March 23, 2022, <a class="link" href="https://etherscan.io/tx/${c.focus}" target="_blank" rel="noreferrer">25,500,000 USDC ${icon('external', 13)}</a> left the bridge contract. The recipient split the funds between two addresses. This overview follows the trades from <b>USDC to ETH</b>.</p>
    <div class="branch-scroll" role="region" aria-label="Flow diagram" tabindex="0">
      <div class="branch-labels"><b>Withdrawal</b><b>Split</b><b>ETH returned</b></div>
      ${chart(data, cols, origin, links, false, roleFor)}${chart(data, cols, origin, links, true, roleFor)}</div>${flowHint}
    <p>Both accounts traded USDC for ETH. Five transfers then sent <b>${amount(data.returns.toString(), 18)} ETH</b> back to the original account. This does not show repayment to victims. Line widths use a separate scale for each asset. Prior balances and fees can explain differences.</p>
    ${lists.join('')}`
  return { html, links }
}

export function branchView(data, tx, m, net, demo, roleFor) {
  const format = (raw) => amount(raw, m.decimals) + ' ' + esc(m.symbol)
  const cols = columns(data.edges, m.to, m.ceiling || m.raw)
  const hasMerge = !!data.merges.length
  const view = cols[1].size && cols[2].size <= 24 && cols[1].size <= 12
  const links = view ? groupRoutes(data.edges, tx.chain, m) : []
  const message = !data.edges.length
    ? 'No matching outgoing transfers in the loaded data.'
    : !view
      ? 'Too many transfers to show on the map. See the list below.'
      : hasMerge
        ? data.merges
            .map(
              (group) =>
                `<b>${format(group.amount)}</b> converges at <b>${short(group.address)}</b> along ${group.paths} paths.`
            )
            .join('<br>')
        : 'No paths rejoin within the two steps shown.'
  const last = cols[2].size ? 2 : 1
  const ends = [...cols[last]]
  const destinations = ends.length
    ? `<div class="destinations"><b>Step ${last} · ${ends.length} ${ends.length === 1 ? 'destination' : 'destinations'}</b>
    <ul>${ends.map(([address, raw]) => `<li><span class="mono" title="${address}">${short(address)}</span> ${format(raw.toString())}</li>`).join('')}</ul></div>`
    : ''
  const line = (e) => `<div class="flow-line"><div>
      <span class="mono">${short(e.from)} → ${short(e.to)}</span>
      <small>${day(date(e))} at ${clock(date(e))} · ${short(e.hash)} ${copy(e.hash)}</small></div>
      <div>${format(e.amount)}${e.raw !== e.amount ? `<small>Observed transfer of ${format(e.raw)}</small>` : ''}</div>
      ${demo ? '' : `<a href="${net.explorer}/tx/${e.hash}" target="_blank" rel="noreferrer" aria-label="View transaction">${icon('external', 16)}</a>`}</div>`
  const html = `<div class="branch-source">${networkLabel(net)}${demo ? '<b>Demo</b>' : ''}
    <span>${format(m.ceiling || m.raw)} tracked from ${short(tx.hash)}</span></div>
    ${
      view
        ? `<div class="branch-scroll" role="region" aria-label="Flow diagram" tabindex="0">
      <div class="branch-labels"><b>Received</b><b>${cols[1].size > 1 ? 'Split' : 'First step'}</b>${cols[2].size ? `<b>${hasMerge ? 'Merge' : 'Second step'}</b>` : ''}</div>
      ${chart(data, cols, m, links, false, roleFor)}${chart(data, cols, m, links, true, roleFor)}</div>${flowHint}`
        : ''
    }
    <div class="flow-message">${message}</div>${destinations}
    ${data.warnings.map((w) => `<div class="note warn">${esc(w)}</div>`).join('')}
    <p>This trace stops when the asset changes. It matches each incoming amount to the earliest outgoing transfers of the same asset. An account can also spend funds it already held, so the diagram shows a possible path.</p>
    <details class="evidence"><summary>Observed transfers (${data.edges.length + 1})</summary>
      ${line({ ...tx, from: m.from, to: m.to, amount: m.ceiling || m.raw, raw: m.raw })}
      ${data.edges.map(line).join('')}</details>`
  return { html, links }
}
