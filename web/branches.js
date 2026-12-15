import { avatar, icon, esc, short } from './graphics.js'
import { amount, date, day, clock, networkLabel, copy } from './feed.js'

// One node per (step, address). The same address can appear again in a cycle.
function columns(edges, root, limit) {
  const cols = [new Map([[root, BigInt(limit)]]), new Map(), new Map()]
  for (const e of edges) {
    const col = cols[e.depth]
    col.set(e.to, (col.get(e.to) || 0n) + BigInt(e.amount))
  }
  return cols
}

function chart(data, cols, token, mobile) {
  const maxRows = Math.max(...cols.map((c) => c.size))
  const width = mobile ? Math.max(334, 155 * maxRows) : 820
  const height = mobile ? 385 : Math.max(254, 108 * maxRows)
  const points = cols.map(
    (col, i) =>
      new Map(
        [...col.keys()].map((address, k) => {
          const step = i / 2
          const ratio = (k + 0.5) / col.size
          return [
            address,
            mobile ? [width * ratio, 46 + (height - 92) * step] : [98 + (width - 196) * step, height * ratio],
          ]
        })
      )
  )
  const total = Number([...cols[0].values()][0])
  const routes = new Map()
  for (const e of data.edges) {
    const key = e.depth + e.from + e.to
    if (!routes.has(key)) routes.set(key, { ...e, weight: 0n })
    routes.get(key).weight += BigInt(e.amount)
  }
  const lines = [...routes.values()]
    .map(({ depth, from, to, weight }) => {
      const [x, y] = points[depth - 1].get(from)
      const [a, b] = points[depth].get(to)
      const mx = (x + a) / 2,
        my = (y + b) / 2
      const path = mobile
        ? `M${x} ${y}C${x} ${my} ${a} ${my} ${a} ${b}`
        : `M${x} ${y}C${mx} ${y} ${mx} ${b} ${a} ${b}`
      const angle = (Math.atan2(b - y, a - x) * 180) / Math.PI
      const base = depth === 2 && data.returns ? Number(data.returns) : total
      const thickness = 4 + Math.sqrt(Number(weight) / base) * (mobile ? 13 : 25)
      return `<g fill="none" stroke="${depth === 1 ? '#f9764a' : '#0bb282'}">
      <path d="${path}" stroke-width="${thickness}" opacity=".21"/>
      <path d="${path}" stroke-width="1.8" stroke-dasharray="4 5"/>
      <path transform="translate(${mx},${my}) rotate(${angle})" d="M-4 -5 3 0-4 5" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.6"/></g>`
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
          return `<div class="branch-box level-${i}" style="top:${(100 * y) / height}%;left:${(100 * x) / width}%">
      <span>${avatar(address, 19)} ${short(address)}</span>
      <b title="${full}">${text}</b></div>`
        })
        .join('')
    )
    .join('')
  return `<div class="branch-board ${mobile ? 'vertical' : 'horizontal'}" style="min-width:${mobile ? Math.min(width, 155 * maxRows) : 680}px;height:${height}px">
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${boxes}</div>`
}

const ether = (raw) => '≈ ' + amount(((raw + 50000000000000n) / 100000000000000n).toString(), 4) + ' ETH'
function compact(raw, m) {
  if (m.decimals == null) return amount(raw.toString(), null)
  const symbol = esc(m.symbol)
  for (const [power, unit] of [
    [9, 'Md'],
    [6, 'M'],
  ]) {
    const scale = 10n ** BigInt(power + m.decimals)
    if (raw >= scale) {
      const scaled = (raw * 100n + scale / 2n) / scale
      return (
        (scaled * scale === raw * 100n ? '' : '≈ ') + amount(scaled.toString(), 2) + ' ' + unit + ' ' + symbol
      )
    }
  }
  const text = amount(raw.toString(), m.decimals)
  if (text.length < 10) return text + ' ' + symbol
  if (m.decimals > 2) {
    const scale = 10n ** BigInt(m.decimals - 2)
    const rounded = (raw + scale / 2n) / scale
    return (rounded ? '≈ ' + amount(rounded.toString(), 2) : '&lt; 0,01') + ' ' + symbol
  }
  return text + ' ' + symbol
}

// This is an observed sequence from one documented incident, independent of
// the same-asset allocation model. Never add amounts across the two units.
export function roninView(items, c) {
  const origin = items.find((t) => t.hash === c.focus).moves[0]
  const rows = items.flatMap((t) => t.moves.map((m) => ({ ...m, tx: t })))
  const sends = rows.filter((m) => m.from === c.wallet && m.token === origin.token)
  const branches = [...new Set(sends.map((m) => m.to))]
  const received = rows.filter((m) => m.to === c.wallet && branches.includes(m.from) && !m.token)
  const sum = (moves) => moves.reduce((s, m) => s + BigInt(m.raw), 0n)
  const data = {
    returns: sum(received),
    edges: [
      ...sends.map((m) => ({ ...m, depth: 1, amount: m.raw })),
      ...received.map((m) => ({ ...m, depth: 2, amount: m.raw })),
    ],
  }
  const cols = columns(data.edges, c.wallet, origin.raw)
  const lists = branches.map((a) => {
    const swaps = items.filter((t) => t.caller === a && t.actions.some((op) => op.kind === 'swap'))
    const outgoing = received.filter((m) => m.from === a)
    const input = sends.filter((m) => m.to === a)
    const txs = [...input.map((m) => m.tx), ...swaps, ...outgoing.map((m) => m.tx)].sort(
      (a, b) => a.block - b.block || a.index - b.index
    )
    return `<details class="evidence"><summary>${avatar(a, 19)} ${short(a)} · ${swaps.length} swaps via ${esc(swaps[0].protocol)} · ${ether(sum(outgoing))} renvoyés</summary>
    ${txs
      .map(
        (tx) => `<div class="flow-line"><div>${clock(date(tx))} · ${short(tx.hash)} ${copy(tx.hash)}
      <small>${tx.moves.length > 1 ? 'Swap' : tx.moves[0].from === a ? 'Retour en ETH' : 'Réception d’USDC'}</small></div>
      <div>${tx.moves.map((m) => amount(m.raw, m.decimals) + ' ' + esc(m.symbol)).join(' → ')}</div>
      <a href="https://etherscan.io/tx/${tx.hash}" target="_blank" rel="noreferrer" aria-label="Vérifier sur Etherscan">${icon('external', 16)}</a></div>`
      )
      .join('')}</details>`
  })
  return `<p>Le 23 mars 2022, <a class="link" href="https://etherscan.io/tx/${c.focus}" target="_blank" rel="noreferrer">25 500 000 USDC ${icon('external', 13)}</a> quittent le contrat du bridge. Le destinataire les répartit entre deux adresses.</p>
    <div class="branch-scroll">
      <div class="branch-labels"><b>Retrait reçu</b><b>Répartition</b><b>Retours en ETH</b></div>
      ${chart(data, cols, origin, false)}${chart(data, cols, origin, true)}</div>
    <p>Les deux adresses échangent des USDC contre des ETH. Cinq transferts ramènent ensuite <b>${amount(data.returns.toString(), 18)} ETH</b> à l’adresse de départ. Les largeurs sont calculées séparément pour chaque actif. Les soldes antérieurs et les frais peuvent expliquer des écarts.</p>
    ${lists.join('')}`
}

export function branchView(data, tx, m, net, demo) {
  const format = (raw) => amount(raw, m.decimals) + ' ' + esc(m.symbol)
  const cols = columns(data.edges, m.to, m.ceiling || m.raw)
  const hasMerge = !!data.merges.length
  const view = cols[1].size && cols[2].size <= 24 && cols[1].size <= 12
  const message = !data.edges.length
    ? 'Aucune sortie compatible dans les données chargées.'
    : !view
      ? 'Parcours trop dense pour la carte. Les mouvements sont détaillés ci-dessous.'
      : hasMerge
        ? data.merges
            .map(
              (group) =>
                `<b>${format(group.amount)}</b> convergent vers <b>${short(group.address)}</b> par ${group.paths} chemins.`
            )
            .join('<br>')
        : 'Aucun regroupement observé dans les deux étapes chargées.'
  const line = (e) => `<div class="flow-line"><div>
      <span class="mono">${short(e.from)} → ${short(e.to)}</span>
      <small>${day(date(e))} à ${clock(date(e))} · ${short(e.hash)} ${copy(e.hash)}</small></div>
      <div>${format(e.amount)}${e.raw !== e.amount ? `<small>Transfert observé de ${format(e.raw)}</small>` : ''}</div>
      ${demo ? '' : `<a href="${net.explorer}/tx/${e.hash}" target="_blank" rel="noreferrer" aria-label="Voir la transaction">${icon('external', 16)}</a>`}</div>`
  return `<div class="branch-source">${networkLabel(net)}${demo ? '<b>Démo</b>' : ''}
    <span>${format(m.ceiling || m.raw)} à suivre depuis ${short(tx.hash)}</span></div>
    ${
      view
        ? `<div class="branch-scroll">
      <div class="branch-labels"><b>Réception</b><b>${cols[1].size > 1 ? 'Séparation' : 'Première étape'}</b><b>${hasMerge ? 'Regroupement' : 'Deuxième étape'}</b></div>
      ${chart(data, cols, m, false)}${chart(data, cols, m, true)}</div>`
        : ''
    }
    <div class="flow-message">${message}</div>
    ${data.warnings.map((w) => `<div class="note warn">${esc(w)}</div>`).join('')}
    <p>Hypothèse de traçage sur deux étapes. Chaque montant reçu est affecté aux premières sorties du même actif, dans l’ordre des transactions. Une adresse peut aussi utiliser des fonds qu’elle possédait déjà. Le schéma ne prouve donc pas leur provenance.</p>
    <details class="evidence"><summary>Transferts observés (${data.edges.length + 1})</summary>
      ${line({ ...tx, from: m.from, to: m.to, amount: m.ceiling || m.raw, raw: m.raw })}
      ${data.edges.map(line).join('')}</details>`
}
