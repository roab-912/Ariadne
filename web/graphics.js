// All paths and protocol marks are bundled. Never load a logo from a token contract.
const paths = {
  compass: '<circle cx="12" cy="12" r="9.5"/><path d="m16.5 7.5-2.8 6.2-6.2 2.8 2.8-6.2z"/>',
  history: '<path d="M3 11a9 9 0 1 1 2.2 7M3 5v6h6M12 7v5l3 2"/>',
  key: '<circle cx="16" cy="8" r="5.6"/><path d="m12 12-9 9v-4l2-2h3v-3l3-3M17.5 6.5h.01"/>',
  star: '<path d="m12 2.5 3 6.1 6.8 1-4.9 4.8 1.1 6.9-6-3.3-6 3.3 1-6.9-4.8-4.8L9 8.6z"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9.3 9a2.8 2.8 0 1 1 4.4 2.3Q12 12.4 12 14m0 3h.01"/>',
  wallet:
    '<path d="M4.5 6.5 16 3q2-.5 2 1.5V7M19 11V8.5A1.5 1.5 0 0 0 17.5 7H4a2 2 0 0 1 0-4h0M2 5v13a2 2 0 0 0 2 2h13.5a1.5 1.5 0 0 0 1.5-1.5V16"/><path d="M21 11h-5a2.5 2.5 0 0 0 0 5h5z"/>',
  transaction:
    '<path d="M4 19V5a2 2 0 0 1 2-2h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM14 3v6h6M8 12h8m-8 4h6"/>',
  token: '<circle cx="9" cy="10" r="6.8"/><path d="M15.9 8.2a6.6 6.6 0 1 1-7.5 8.6M9 7v6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  search: '<circle cx="10.6" cy="10.6" r="7.5"/><path d="m16 16 5 5"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2"/>',
  filter:
    '<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  graph:
    '<circle cx="5" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8 10 7-4M8 14l7 4"/>',
  info: '<circle cx="12" cy="12" r="9.4"/><path stroke-width="2.2" d="M12 11v5m0-9h.01"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  out: '<path d="M5 19 19 5M7 5h12v12"/>',
  in: '<path d="M19 5 5 19m12 0H5V7"/>',
  swap: '<path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/>',
  bridge: '<path d="M2 17h20M6 5v15M18 5v15M6 7q6 10 12 0M2 12l4-5m12 0 4 5m-12 .5V17m4-4.5V17"/>',
  lp: '<path d="M12 2c-2 3.5-7 8-7 12a7 7 0 0 0 14 0c0-4-5-8.5-7-12zM9 14a3 3 0 0 0 3 3"/>',
  contract: '<path d="m7 6-5 6 5 6m10-12 5 6-5 6M14 4l-4 16"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  external: '<path d="M14 3h7v7m0-7L10 14m0-10H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5"/>',
  retry: '<path d="M20 6v5h-5m-11 7v-5h5m11-2a8 8 0 0 0-15-3m-1 5a8 8 0 0 0 15 3"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  sort: '<path d="M4 6h11M4 12h8M4 18h5m9-12v14m-3-3 3 3 3-3"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
}
export function icon(name, size = 18) {
  return `<svg class="icon" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.transaction}</svg>`
}
export const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
export const short = (s) => (s ? s.slice(0, 6) + '…' + s.slice(-4) : '—')

const logos = await fetch('/logos.json').then((r) => r.json())
const src = new Map(
  Object.entries(logos).map(([id, svg]) => [id, 'data:image/svg+xml,' + encodeURIComponent(svg)])
)
const chains = { 1: 'ETH', 42161: 'arbitrum-one', 8453: 'base', 137: 'polygon', 56: 'BNB', 101: 'SOL' }
const protocols = {
  'Uniswap V3': 'brand-uniswap',
  'Aave V3': 'brand-AAVE',
  Across: 'ACX',
  'Ronin Bridge': 'ronin',
  WETH: 'ETH',
  '1inch': '1INCH',
  Curve: 'CRV',
}
export function logo(id, size = 20) {
  const img = src.get(id)
  return `<span class="logo" style="--size:${size}px" aria-hidden="true">${img ? `<img src="${img}" alt="">` : icon('token', size)}</span>`
}
export const chainLogo = (id, size = 18) => logo(chains[id], size)
export const mark = (name, size = 21) => logo(protocols[name], size)

export function avatar(seed, size = 22) {
  const colors = [
    ['#c6e8fe', '#236cfa'],
    ['#dcf6e1', '#05966b'],
    ['#f5dffd', '#a869ee'],
    ['#ffeadb', '#fb7044'],
    ['#d8edff', '#169dd6'],
  ]
  if (!seed.startsWith('0x')) {
    let hash = 0
    for (const c of seed) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0
    seed = '0x' + hash.toString(16).padStart(8, '0') + ((hash * 17) >>> 0).toString(16).padStart(8, '0')
  }
  const [bg, fg] = colors[parseInt(seed.slice(2, 6), 16) % colors.length] || colors[0]
  let cells = ''
  for (let k = 0; k < 15; k++) {
    if (parseInt(seed[k + 5], 16) % 2) continue
    const x = (k % 3) + 1,
      y = 1 + Math.floor(k / 3)
    cells += `<path d="M${x} ${y}h1v1h-1zM${6 - x} ${y}h1v1h-1z"/>`
  }
  return `<svg aria-hidden="true" class="ident" width="${size}" height="${size}" viewBox="0 0 7 7" fill="${fg}"><rect width="7" height="7" fill="${bg}"/>${cells}</svg>`
}

function positions(n) {
  switch (n) {
    case 1:
      return [[326, 145]]
    case 2:
      return [
        [63, 145],
        [327, 145],
      ]
    case 3:
      return [
        [80, 57],
        [310, 57],
        [195, 237],
      ]
    case 4:
      return [
        [78, 55],
        [312, 55],
        [78, 235],
        [312, 235],
      ]
    case 5:
      return [
        [76, 50],
        [314, 50],
        [328, 175],
        [62, 175],
        [195, 236],
      ]
    default:
      return [
        [76, 50],
        [314, 50],
        [329, 145],
        [61, 145],
        [76, 240],
        [314, 240],
      ]
  }
}

// A real button serves keyboard users. The wide invisible stroke is the same
// target for pointer users, including on the gaps in the dashed line.
export function flowBadge(link, point) {
  const { number, flow, txs, address, protocol, from, to } = link
  const direction = { in: 'Incoming', out: 'Outgoing', both: 'Both ways' }[flow]
  const label = address
    ? `${direction} · ${esc(protocol || short(address))}`
    : `${short(from)} → ${short(to)}`
  const hint = `Flow ${number} · ${label} · View ${txs.size === 1 ? 'transaction' : txs.size + ' transactions'}`
  const style = point ? `style="left:${point.x}%;top:${point.y}%;--angle:${point.angle}deg"` : ''
  return `<button type="button" class="flow-badge ${flow} ${point ? 'marker' : ''}" data-do="flow" data-number="${number}" ${style} title="${hint}" aria-label="${hint}"><span>${number}</span></button>`
}

export function flowPath(link, path, thickness = 0) {
  return `<g class="edge ${link.flow}" data-do="flow" data-number="${link.number}">
    ${thickness ? `<path d="${path}" stroke-width="${thickness}" opacity=".21"/>` : ''}
    <path class="line" d="${path}"/>
    <path d="${path}" stroke="transparent" stroke-width="24" pointer-events="stroke"/></g>`
}

export const flowHint = `<div class="flow-hint">${icon('graph', 15)}<span>Click an address to open its feed or an arrow to see the transactions.</span></div>`

// Place the marker just past the midpoint to clear the larger central node.
function edge(link, [x, y]) {
  const [sx, sy] = link.parent || [195, 145]
  const dx = x - sx,
    dy = y - sy
  const side = (dx >= 0 ? 1 : -1) * (dy >= 0 ? 1 : -1)
  const bend = side * (dy === 0 ? 0 : 0.11)
  const cx = sx + dx / 2 + bend * dy,
    cy = sy + dy / 2 - bend * dx
  const t = link.parent ? 0.5 : 0.56
  const mx = sx + t * dx + 2 * t * (1 - t) * bend * dy,
    my = sy + t * dy - 2 * t * (1 - t) * bend * dx
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI + (link.flow === 'in' ? 180 : 0)
  return {
    path: flowPath(link, `M${sx} ${sy}Q${cx} ${cy} ${x} ${y}`),
    badge: flowBadge(link, { x: mx / 3.9, y: my / 2.9, angle }),
  }
}

const roles = {
  wallet: ['Wallet', 'wallet'],
  bridge: ['Bridge', 'bridge'],
  contract: ['Smart contract', 'contract'],
  program: ['Program', 'contract'],
  lp: ['LP', 'lp'],
  dex: ['DEX', 'swap'],
  token: ['Token', 'token'],
  tokenaccount: ['SPL account', 'token'],
  transaction: ['Transaction', 'transaction'],
  zero: ['Zero address', 'x'],
  address: ['Address', 'help'],
  mixed: ['Mixed types', 'layers'],
}

export function roleTag(kind, compact = false) {
  const [name, glyph] = roles[kind]
  const hint =
    !compact &&
    ['bridge', 'lp', 'contract', 'dex', 'program', 'address', 'mixed', 'tokenaccount'].includes(kind)
  return `<em class="role-tag role-${kind}" data-role="${kind}">${icon(glyph, 12)}${name}${hint ? `<i data-tip="${kind}">${icon('info', 12)}</i>` : ''}</em>`
}

export function programList(items, root, chain) {
  const programs = [...new Set(items.flatMap((tx) => tx.actions.map((a) => a.address)))].filter(
    (a) => a && a !== root
  )
  if (!programs.length) return ''
  const button = (address) =>
    `<button data-do="node" data-chain="${chain}" data-value="${address}" title="Explore calls to ${address}">${icon('contract', 14)}${short(address)}${icon('right', 13)}</button>`
  return `<details class="programs" ${programs.length <= 3 ? 'open' : ''}><summary>Programs called (${programs.length})</summary><div>${programs.map(button).join('')}</div></details>`
}

export function diagram(nodes, root, kind) {
  if (!nodes.length) return '<div class="empty">No transfers to map</div>'
  const coords = nodes[0].coords ? nodes.map((n) => n.coords) : positions(nodes.length)
  const edges = nodes.flatMap((node, k) => (node.number ? [edge(node, coords[k])] : []))
  const above = coords.some(([x, y]) => x === 195 && y > 145)
  return `<div class="map"><svg viewBox="0 0 390 290" aria-hidden="true" preserveAspectRatio="none">
    ${edges.map((e) => e.path).join('')}</svg>
    ${nodes.every((n) => n.parent || n.detached) ? '' : `<button class="map-center ${above ? 'above' : ''}" data-do="center" title="Open ${root}"><span>${icon(roles[kind][1], 28)}</span><b>${short(root)}${roleTag(kind, true)}</b></button>`}
    ${edges.map((e) => e.badge).join('')}
    ${nodes
      .map((node, k) => {
        const [x, y] = coords[k]
        const label = y < 145 ? (x === 195 ? 'beside' : 'above') : ''
        const [type, glyph] = roles[node.role]
        const symbol = node.protocol
          ? mark(node.protocol, 32)
          : ['wallet', 'address', 'mixed'].includes(node.role)
            ? avatar(node.address, 33)
            : icon(glyph, 23)
        return `<button type="button" class="map-node ${label}" data-do="node" data-value="${node.address}" data-chain="${node.chain}" ${node.number ? `data-number="${node.number}"` : ''} style="left:${x / 3.9}%;top:${y / 2.9}%" title="${type} · Open feed for ${node.address}" aria-label="Explore ${esc(node.protocol || short(node.address))} · ${type}">
        <span>${symbol}</span>
        <b>${esc(node.protocol || short(node.address))}${roleTag(node.role)}</b></button>`
      })
      .join('')}
  </div>
  <div class="legend"><span class="in">${kind === 'program' ? 'Senders' : 'Incoming'}</span><span class="out">${kind === 'program' ? 'Recipients' : 'Outgoing'}</span><span class="both">Both ways</span></div>${kind === 'program' ? '<div class="program-note">Arrows show the participants in transactions that call this program.</div>' : ''}${flowHint}`
}
