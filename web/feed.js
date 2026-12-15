import { icon, esc, short, logo, mark, chainLogo, avatar, flowBadge } from './graphics.js'

export const kinds = { wallet: 'Wallet', transaction: 'Transaction', token: 'Token' }
export const categories = {
  all: 'All',
  transfer: 'Transfers',
  swap: 'Swaps',
  lp: 'Liquidity',
  bridge: 'Bridges',
  contract: 'Contracts',
}
export const glossary = {
  wallet: [
    'Wallet',
    'An address used to hold or send funds. A signature or the absence of code suggests a wallet. Neither reveals who controls it.',
  ],
  address: [
    'Unclassified address',
    'The available data cannot distinguish a wallet from a contract or another type of account.',
  ],
  mixed: [
    'Mixed types',
    'This address has different roles on different networks. Filter by network to see each role.',
  ],
  program: ['Solana program', 'Code that runs on Solana. Calling it can trigger several internal transfers.'],
  tokenaccount: ['SPL account', 'A Solana account that holds a single type of token on behalf of its owner.'],
  zero: ['Zero address', 'This special address can appear when tokens are created or destroyed.'],
  transaction: ['Transaction', 'The arrows group transfers decoded from this transaction.'],
  dex: [
    'Decentralized exchange (DEX)',
    'A router or swap contract arranges a trade between assets. Funds can pass through several liquidity pools.',
  ],
  lp: [
    'Liquidity pool (LP)',
    'A shared supply of tokens managed by a smart contract. People deposit assets so others can trade them and may earn a share of the fees. LP can also mean liquidity provider.',
  ],
  swap: [
    'Swap',
    'A trade of one asset for another through a protocol. One swap can use several liquidity pools.',
  ],
  contract: [
    'Smart contract',
    'A program on a blockchain that follows rules, for example to lend tokens or manage a pool.',
  ],
  bridge: [
    'Bridge',
    'A service that connects networks. A deposit on one network may lead to a payout on another. Ariadne checks for matching Across events.',
  ],
  token: [
    'Token',
    'An asset identified by its network and its EVM contract or Solana mint. Different tokens can share a symbol.',
  ],
  trace: [
    'Limit per path',
    'The most that could come from the starting amount given the previous steps. Paths can overlap, so adding their limits may count the same funds twice.',
  ],
  activity: ['Recorded activity', 'Transactions per day in the filtered feed. Only loaded results count.'],
  gas: [
    'Execution fee',
    'Gas used multiplied by the effective gas price. Additional network costs such as posting data on another chain are excluded.',
  ],
}
export function info(id) {
  return `<button type="button" class="info" aria-label="Definition · ${glossary[id][0]}" data-tip="${id}">${icon('info', 15)}</button>`
}
export const copy = (text) =>
  `<button type="button" class="icon-btn copy" data-do="copy" data-text="${esc(text)}" aria-label="Copy ${esc(text)}" title="Copy">${icon('copy', 16)}</button>`
export const txId = (tx) => tx.chain + '-' + tx.hash
export const date = (tx) => new Date(typeof tx.time === 'number' ? tx.time * 1000 : tx.time)
export const day = (d) => d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
export const clock = (d) =>
  d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const networkLabel = (net) => `<span class="network">${chainLogo(net.id, 16)}${net.name}</span>`
export const timestamp = (tx) => date(tx).getTime()
export const chronological = (a, b) =>
  timestamp(a) - timestamp(b) ||
  (a.chain ?? 0) - (b.chain ?? 0) ||
  a.block - b.block ||
  (a.index ?? 0) - (b.index ?? 0) ||
  a.hash.localeCompare(b.hash)

export function amount(raw, decimals) {
  // Format the decimal string directly, including sub-wei dust and uint256 quantities.
  const digits = raw.padStart((decimals || 0) + 1, '0')
  const integer = decimals ? digits.slice(0, -decimals) : digits
  const rest = decimals ? digits.slice(-decimals).replace(/0+$/, '') : ''
  return (
    integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',') +
    (rest ? '.' + rest : '') +
    (decimals == null ? ' raw units' : '')
  )
}
export function quantity(m, exact = false, sign = '') {
  const full = amount(m.raw, m.decimals)
  const [whole, part] = full.split('.')
  let shown = full
  if (!exact && part?.length > 6) {
    shown = whole === '0' && /^0{6}/.test(part) ? '< 0.000001' : '≈ ' + whole + '.' + part.slice(0, 6)
  }
  const symbol = esc(m.symbol)
  return `<span class="amount" title="${esc(full)} ${symbol}${m.token ? ' · ' + m.token : ''}">${logo(m.symbol, 22)}<span>${sign}${esc(shown)} ${symbol}</span></span>`
}

function describe(tx, query) {
  const first = tx.moves[0]
  const op = tx.actions.find((a) => a.bridge) || tx.actions[0]
  if (tx.status === 'failed') return ['contract', 'Transaction failed', 'contract']
  if (tx.protocol === 'Ronin Bridge') return ['bridge', 'Bridge withdrawal', 'bridge']
  if (op?.kind === 'swap') return ['swap', 'Swap', 'swap']
  if (op?.kind === 'add') return ['lp', 'Liquidity added (LP)', 'lp']
  if (op?.kind === 'remove') return ['lp', 'Liquidity removed (LP)', 'lp']
  if (op?.kind === 'bridge')
    return ['bridge', op.bridge.fill ? 'Bridge arrival' : 'Bridge departure', 'bridge']
  if (op?.kind === 'contract')
    return ['contract', tx.chain === 101 ? 'Solana program' : 'Smart contract', 'contract']
  if (!first) return ['transaction', 'Transaction', 'transfer']
  if (query.kind === 'wallet' && first.from !== first.to)
    return first.to === query.value
      ? ['in', 'Transfer received', 'transfer']
      : ['out', 'Transfer sent', 'transfer']
  return ['out', 'Transfer', 'transfer']
}
export const category = (tx, q) => describe(tx, q)[2]

function summary(tx, q, nets) {
  const m = tx.moves[0]
  if (!m) return tx.status === 'failed' ? 'No transfer executed' : 'No transfer decoded'
  const bridge = tx.actions.find((a) => a.bridge)?.bridge
  const list = tx.moves.slice()
  const swap = category(tx, q) === 'swap'
  if (swap && q.kind === 'wallet')
    list.sort((a, b) => Number(b.from === q.value) - Number(a.from === q.value))
  const amounts = list
    .slice(0, 2)
    .map((item) => quantity(item))
    .join(icon(swap ? 'arrow' : 'plus', 18))
  if (bridge) {
    const name = (id) => nets.get(id)?.name || 'Network ' + id
    return `${quantity(m)} <span class="route">${name(bridge.origin)} ${icon('arrow', 15)} ${name(bridge.destination)}</span>`
  }
  return amounts + (list.length > 2 ? `<span class="muted">+${list.length - 2}</span>` : '')
}

function party(tx, q, type, group) {
  if (tx.protocol) return `<span class="party">${mark(tx.protocol)} ${esc(tx.protocol)}</span>`
  const m = tx.moves[0]
  const address = tx.actions[0]?.address || (type === 'in' ? m?.from : m?.to) || tx.target
  if (!address) return ''
  const pre = group === 'transfer' && q.kind === 'wallet' ? (type === 'in' ? 'from' : 'to') : ''
  return `<span class="party">${pre} ${avatar(address, 19)} <span class="mono">${short(address)}</span></span>`
}

function card(tx, q, nets, nodes) {
  const [type, title, group] = describe(tx, q)
  const net = nets.get(tx.chain)
  const amountLabel = tx.moves.slice(0, 2).map((m) => `${amount(m.raw, m.decimals)} ${esc(m.symbol)}`)
  const detailLabel = [title, ...amountLabel, short(tx.hash)].join(' · ')
  const tip = group === 'transfer' ? '' : info(group === 'contract' && tx.chain === 101 ? 'program' : group)
  const links = nodes.filter((n) => n.number && n.txs.has(txId(tx)))
  return `<article class="event ${type}">
    <div class="rail"><span>${icon(type, 21)}</span></div>
    <div class="card" data-do="details" data-id="${txId(tx)}">
      <div class="event-top">
        <h3><button aria-label="${detailLabel}" data-do="details" data-id="${txId(tx)}">${title}</button>${tip}</h3>
        <div class="event-party">${links.map((link) => flowBadge(link)).join('')}${party(tx, q, type, group)}</div>
        <div class="event-meta">${networkLabel(net)}<time>${clock(date(tx))}</time></div>
      </div>
      <div class="event-bottom">
        <div class="amounts">${summary(tx, q, nets)}</div>
        <div class="hash mono">${short(tx.hash)} ${copy(tx.hash)}</div>
      </div>
      ${tx.moves[0]?.ceiling ? `<div class="ceiling">Path limit ${info('trace')} ${amount(tx.moves[0].ceiling, tx.moves[0].decimals)} ${esc(tx.moves[0].symbol)}</div>` : ''}
      ${tx.status === 'unverified' ? '<small>Unverified receipt</small>' : ''}
    </div>
  </article>`
}

export function timeline(items, query, nets, nodes) {
  let prev = ''
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  return items
    .map((tx) => {
      const d = date(tx),
        key = day(d)
      const weekday = d.toLocaleDateString('en-US', { weekday: 'long' })
      const name =
        key === day(today)
          ? 'Today'
          : key === day(yesterday)
            ? 'Yesterday'
            : weekday[0].toUpperCase() + weekday.slice(1)
      const label = key === prev ? '' : `<div class="day"><span></span>${name}<small>${key}</small></div>`
      prev = key
      return label + card(tx, query, nets, nodes)
    })
    .join('')
}

// Prefer observed protocol roles to a generic account type. A transfer alone
// does not prove that the recipient is a wallet.
export function entityRoles(items, q, observed) {
  const index = new Map()
  const rank = ['address', 'wallet', 'contract', 'program', 'tokenaccount', 'token', 'dex', 'lp', 'bridge']
  function set(address, chain, role) {
    if (!address || !rank.includes(role)) return
    if (!index.has(address)) index.set(address, new Map())
    const byChain = index.get(address)
    if (rank.indexOf(role) > rank.indexOf(byChain.get(chain))) byChain.set(chain, role)
  }
  for (const [chain, roles] of observed) {
    for (const [address, role] of Object.entries(roles)) set(address, chain, role)
  }
  for (const tx of items) {
    const { chain, protocol } = tx
    set(tx.caller, chain, 'wallet')
    for (const m of tx.moves) {
      set(m.token, chain, 'token')
      for (const address of [m.from, m.to]) set(address, chain, q.demo ? 'wallet' : 'address')
    }
    for (const action of tx.actions) {
      let role = chain === 101 ? 'program' : 'contract'
      if (action.kind === 'bridge' || protocol === 'Ronin Bridge') role = 'bridge'
      else if (action.kind === 'add' || action.kind === 'remove') role = 'lp'
      else if (action.kind === 'swap') role = 'dex'
      set(action.address, chain, role)
      if (role === 'dex' && protocol) set(tx.target, chain, 'dex')
    }
  }
  return (address, chain) => {
    if (/^0x0+$/.test(address)) return 'zero'
    const roles = index.get(address)
    if (!roles) return 'address'
    if (chain) return roles.get(chain) || 'address'
    const known = new Set(roles.values())
    return known.size > 1 ? 'mixed' : known.values().next().value
  }
}

export function entities(items, q) {
  const nodes = new Map()
  // Insert links and their transactions chronologically, regardless of feed order.
  const ordered = [...items].sort(chronological)
  function record(address, direction, tx) {
    if (!address || address === q.value) return
    if (!nodes.has(address))
      nodes.set(address, {
        address,
        first: tx,
        txs: new Map(),
        chain: tx.chain,
        flow: direction,
        protocol: null,
      })
    const node = nodes.get(address)
    if (node.flow !== direction) node.flow = 'both'
    if (node.chain !== tx.chain) node.chain = 0
    node.txs.set(txId(tx), tx)
    if (tx.actions.some((a) => a.address === address) || tx.target === address) node.protocol ||= tx.protocol
    return node
  }
  for (const tx of ordered) {
    const program = tx.chain === 101 && tx.actions.some((a) => a.address === q.value)
    for (const m of tx.moves) {
      if (q.kind === 'wallet' && !program) {
        if (m.to === q.value) record(m.from, 'in', tx)
        if (m.from === q.value) record(m.to, 'out', tx)
      } else {
        record(m.from, 'in', tx)
        record(m.to, 'out', tx)
      }
    }
    if (!tx.moves.length && tx.status === 'success' && tx.chain !== 101) record(tx.target, 'out', tx)
  }
  // An incident can also contain exchanges made by the two intermediaries.
  if (q.overview && q.case_id === 'ronin') {
    const parents = new Map()
    for (const tx of ordered.filter((t) => t.actions.some((a) => a.kind === 'swap'))) {
      if (!parents.has(tx.caller)) parents.set(tx.caller, parents.size)
      const side = parents.get(tx.caller)
      if (!nodes.has(tx.caller)) record(tx.caller, 'both', tx).detached = true
      const parent = nodes.get(tx.caller)
      parent.coords = [side === 0 ? 326 : 64, 106]
      const protocol = record(tx.target, 'both', tx)
      protocol.parent = parent.coords
      protocol.source = tx.caller
      protocol.coords = [parent.coords[0], 230]
    }
    if (parents.size) {
      const free = [
        [195, 36],
        [64, 106],
      ]
      for (const node of nodes.values()) if (!node.coords) node.coords = node.protocol ? free[0] : free[1]
    }
  }
  const selection = [...nodes.values()]
    .sort((a, b) => b.txs.size - a.txs.size || Number(!!b.protocol) - Number(!!a.protocol))
    .slice(0, 6)
    .sort((a, b) => chronological(a.first, b.first))
  let number = 0
  for (const node of selection) if (!node.detached) node.number = ++number
  return selection
}

const colors = {
  1: '#637eef',
  42161: '#32a8e8',
  8453: '#1853ee',
  137: '#9459e8',
  56: '#e7ac13',
  101: '#7547dd',
}
export function breakdown(items, nets, chain) {
  const rows = [...nets.values()]
    .map((n) => ({ ...n, count: items.filter((i) => i.chain === n.id).length }))
    .filter((n) => n.count)
    .sort((a, b) => b.count - a.count)
  const pct = (n) => (100 * n.count) / items.length
  return `<div class="panel-title"><h2>Activity by network</h2>${chain ? '<button class="link" data-do="chain" data-value="0">Clear</button>' : ''}</div>
    <div class="stack">${rows.map((n) => `<span style="flex:${n.count};background:${colors[n.id]}"></span>`).join('')}</div>
    <div class="net-list">${rows.map((n) => `<button data-do="chain" data-value="${n.id}" aria-pressed="${chain === n.id}">${chainLogo(n.id, 21)}${n.name}<b>${n.count}</b><span>${pct(n).toLocaleString('en-US', { maximumFractionDigits: 1 })}%</span></button>`).join('')}</div>`
}

export function evolution(items) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Math.max(...items.map(timestamp)))
    d.setDate(d.getDate() + i - 6)
    return { d, count: items.filter((t) => day(date(t)) === day(d)).length }
  })
  const max = Math.max(...days.map((t) => t.count), 1)
  return `<div class="panel-title"><h2>7-day activity ${info('activity')}</h2></div>
    <div class="bars">${days.map(({ d, count }) => `<div title="${day(d)} · ${count}"><strong>${count}</strong><span style="height:${2 + (count / max) * 62}px"></span>${d.toLocaleDateString('en-US', { day: '2-digit', month: '2-digit' })}</div>`).join('')}</div>`
}
