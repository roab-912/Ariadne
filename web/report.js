import { amount, date, category } from './feed.js'
import { short } from './graphics.js'
import { roninPath } from './branches.js'
import { createPdf } from './pdf.js'

const roles = {
  bridge: 'Cross-network bridge',
  dex: 'Exchange service',
  lp: 'Liquidity pool',
  contract: 'Smart contract',
  program: 'Solana program',
  token: 'Digital asset',
  wallet: 'Likely wallet',
  tokenaccount: 'Token account',
  zero: 'Special address',
  address: 'Unknown role',
}
const kinds = { wallet: 'Address', token: 'Digital asset', transaction: 'Transaction' }
const groups = {
  transfer: 'Transfers',
  swap: 'Swaps',
  lp: 'Pools',
  contract: 'Programs',
  bridge: 'Bridges',
  failed: 'Failed',
  unverified: 'Unverified',
}
const operations = {
  swap: 'Trade of one asset for another',
  add: 'Deposit into a liquidity pool',
  remove: 'Withdrawal from a liquidity pool',
  contract: 'Program call',
}
const day = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long', year: 'numeric' })
const stamp = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23' })
const quantity = (m, raw = m.raw, symbol = m.symbol) => amount(raw, m.decimals) + ' ' + symbol
const count = (n, term) => n + ' ' + term + (n !== 1 ? 's' : '')
const chainName = (nets, id) => nets.get(id)?.name || 'Network ' + id

// Use a stable label per public address and network. Labels make no claim about ownership.
function directory({ q, nets, solanaId, role, incident }, route) {
  const entries = new Map()
  const names = new Map()
  const taken = new Set()
  let serial = 0
  if (route) {
    names.set(route.origin.from, 'Ronin Bridge')
    names.set(incident.wallet, 'Main account')
    route.paths.forEach(({ address }, i) => names.set(address, 'Account ' + 'AB'[i]))
  }
  function label(chain, address, preferred) {
    const key = chain + '-' + address
    if (!entries.has(key)) {
      const type = role(address, chain)
      const net = nets.get(chain)
      const subject = q.kind === 'wallet' && address === q.value
      const base = names.get(address) || (subject ? 'Selected address' : preferred)
      const prefix = type === 'contract' || type === 'program' ? 'Program' : 'Address'
      let title = base || prefix + ' ' + ++serial
      // Two tokens or contracts can share a name on the same network.
      if (taken.has(chain + '-' + title)) title += ' (' + ++serial + ')'
      taken.add(chain + '-' + title)
      const path = chain === solanaId ? (type === 'token' ? 'token' : 'account') : 'address'
      entries.set(key, {
        address,
        title,
        type: roles[type],
        network: net.name,
        url: q.demo ? null : net.explorer + '/' + path + '/' + address,
      })
    }
    return entries.get(key).title
  }
  return { entries, label }
}

function describeAction(a, tx, nets, pairs) {
  if (tx.protocol === 'Ronin Bridge') return 'Withdrawal from the Ronin Bridge'
  if (a.bridge) {
    const b = a.bridge
    const peer = pairs.get(b.fingerprint)?.get(!b.fill)
    const caption = b.fill
      ? 'Arrival from ' + chainName(nets, b.origin)
      : 'Departure to ' + chainName(nets, b.destination)
    return caption + ' via a bridge' + (peer ? ' · linked step ' + peer : ' · other step not observed')
  }
  return operations[a.kind] + (tx.protocol ? ' via ' + tx.protocol : '')
}

function stepsFor(selection, book, route) {
  const { items, q, nets, solanaId, incident } = selection
  const pairs = new Map()
  items.forEach((tx, i) => {
    for (const { bridge: b } of tx.actions) {
      if (!b || tx.status !== 'success') continue
      if (!pairs.has(b.fingerprint)) pairs.set(b.fingerprint, new Map())
      pairs.get(b.fingerprint).set(b.fill, i + 1)
    }
  })
  return items.map((tx, i) => {
    const net = nets.get(tx.chain)
    const failed = tx.status === 'failed'
    const type = tx.status === 'success' ? category(tx, q) : tx.status
    const actions = new Set()
    for (const a of tx.actions) {
      const label = book.label(tx.chain, a.address, tx.protocol)
      const text = describeAction(a, tx, nets, pairs)
      actions.add(tx.protocol ? text : text + ' · ' + label)
    }
    const moves = failed
      ? []
      : tx.moves.map((m) => {
          const from = book.label(tx.chain, m.from)
          const to = book.label(tx.chain, m.to)
          const label = m.token && book.label(tx.chain, m.token, m.symbol)
          const symbol = label && label !== m.symbol ? m.symbol + ' · ' + short(m.token) : m.symbol
          return {
            from,
            to,
            value: quantity(m, m.raw, symbol),
            ceiling: m.ceiling && quantity(m, m.ceiling, symbol),
          }
        })
    let title = [...actions][0] || 'Transfer between two addresses'
    const m = tx.moves[0]
    if (failed) title = 'Failed transaction'
    else if (!tx.actions.length && moves.length === 1) {
      if (m.from === m.to) title = 'Transfer to the same address'
      else if (route && m.to === incident.wallet) title = 'ETH returned to the main account'
      else if (route) title = 'Transfer to account ' + moves[0].to.at(-1)
      else if (q.kind === 'wallet' && m.to === q.value) title = 'The selected address received funds'
      else if (q.kind === 'wallet' && m.from === q.value) title = 'The selected address sent funds'
    } else if (route && type === 'swap') {
      title = moves[0].from + ' · USDC traded for ETH via ' + tx.protocol
    } else if (!tx.actions.length) title = moves.length ? 'Multiple transfers' : 'No transfer identified'
    const notes = failed ? ['No funds moved. Fees may still apply.'] : [...actions].slice(1)
    if (!failed && !moves.length) notes.push('No transfer could be identified in the available data.')
    if (type === 'unverified') notes.unshift('Check the outcome of this transaction on the network.')
    const sol = tx.chain === solanaId
    const meta = [
      (sol ? 'Slot ' : 'Block ') + tx.block,
      tx.index != null && 'position ' + tx.index,
      tx.fee && 'network fee ' + amount(tx.fee, sol ? 9 : 18) + ' ' + net.native,
    ]
    return {
      number: i + 1,
      title,
      notes,
      type,
      network: net.name,
      time: stamp.format(date(tx)),
      moves,
      meta: meta.filter(Boolean).join(' · '),
      hash: tx.hash,
      url: q.demo ? null : net.explorer + '/tx/' + tx.hash,
    }
  })
}

function filterLabels({ filters: f, nets, items, q }) {
  const labels = []
  if (f.type !== 'all') labels.push(groups[f.type])
  if (f.chain) labels.push(nets.get(f.chain).name)
  if (f.period) labels.push(f.period === 1 ? 'Last 24 hours' : 'Last ' + f.period + ' days')
  if (f.party) labels.push('Counterparty ' + f.party)
  if (f.asset) {
    const m = items[0].moves.find((m) => items[0].chain + '-' + (m.token || 'native') === f.asset)
    labels.push(m.symbol + ' on ' + nets.get(items[0].chain).name + (m.token ? ' · ' + m.token : ''))
  }
  if (q.trace) labels.push((q.trace.backward ? 'Before' : 'After') + ' transaction ' + q.trace.hash)
  if (q.fingerprint) labels.push('Search for the other step of a cross-network transfer')
  return labels
}

function scopeNotes({ q, incident, notices, more, nets, items, solanaId }) {
  const notes = []
  if (q.demo) notes.push('Practice exercise. All transactions and amounts in this example are fictional.')
  else if (incident)
    notes.push(
      'This archive covers selected Ethereum transactions from Blockscout. Some intermediate trades and later transfers are outside its scope.'
    )
  else
    notes.push(
      'This report uses data loaded from Alchemy. Filters select entire transactions, which may contain several transfers.'
    )
  if (more.length)
    notes.push('More pages are available on ' + more.map((id) => nets.get(id).name).join(', ') + '.')
  if (q.trace)
    notes.push(
      'The limit is the most that could come from the original amount. Paths can overlap, so adding their limits may count the same funds twice.'
    )
  if (!q.demo && q.chain === solanaId)
    notes.push(
      'Solana results include only explicit transfers. An address search covers up to six current token accounts. A token search may miss transactions that omit its mint address.'
    )
  if (
    items.some(
      (t, i) =>
        i &&
        t.time === items[i - 1].time &&
        (t.chain !== items[i - 1].chain || t.index == null || items[i - 1].index == null)
    )
  )
    notes.push(
      'When timestamps match, the order across networks or between transactions with unknown positions is approximate.'
    )
  return [...notes, ...notices]
}

// Describe the most frequently transferred asset in the selection. Only combine
// confirmed amounts with the same network, asset identifier and decimal scale.
function finding({ q, items, nets }) {
  if (q.trace)
    return 'These steps show possible paths. The address may also have spent funds it held before the transfer.'
  if (items.length === 1 && items[0].status === 'failed')
    return 'The network recorded a failed attempt. Any fees shown cover the cost of processing the attempt.'
  if (q.kind !== 'wallet' || q.overview) return
  const assets = new Map()
  for (const tx of items) {
    if (tx.status !== 'success') continue
    for (const m of tx.moves) {
      if (m.from === m.to || (m.from !== q.value && m.to !== q.value) || m.decimals == null) continue
      const key = tx.chain + '-' + (m.token || 'native')
      if (!assets.has(key)) assets.set(key, { chain: tx.chain, m, sent: 0n, received: 0n, n: 0 })
      const totals = assets.get(key)
      if (totals.m.decimals !== m.decimals || totals.m.symbol !== m.symbol) return
      totals[m.to === q.value ? 'received' : 'sent'] += BigInt(m.raw)
      totals.n++
    }
  }
  const top = [...assets.values()].sort((a, b) => b.n - a.n)[0]
  if (!top) return
  const { m, chain, received, sent } = top
  const amounts = [
    received && 'received ' + quantity(m, received.toString()),
    sent && 'sent ' + quantity(m, sent.toString()),
  ]
    .filter(Boolean)
    .join(' and ')
  if (!amounts || amounts.length > 80) return
  const token = m.token ? ' (' + short(m.token) + ')' : ''
  return (
    'On ' +
    nets.get(chain).name +
    ', the selected address ' +
    amounts +
    token +
    '. These amounts cover visible transfers of this asset and exclude network fees.'
  )
}

export function investigation(selection) {
  const { q, items, incident, trail, nets, loaded } = selection
  const filters = filterLabels(selection)
  const route = incident && q.overview && items.length === loaded && roninPath(items, incident)
  const book = directory(selection, route)
  const steps = stepsFor(selection, book, route)
  const moves = steps.flatMap((s) => s.moves)
  const counts = new Map()
  for (const s of steps) counts.set(s.type, (counts.get(s.type) || 0) + 1)
  const networks = [...new Set(steps.map((s) => s.network))]
  const start = day.format(date(items[0]))
  const end = day.format(date(items.at(-1)))
  const title = route
    ? 'The Ronin Bridge attack'
    : incident
      ? 'Ronin Bridge · Selected activity'
      : {
          wallet: 'Activity at an address',
          token: 'Movement of a digital asset',
          transaction: 'Transaction analysis',
        }[q.kind]
  const source = q.demo ? 'Practice exercise' : incident ? 'Historical archive' : 'Live search'
  const targets = trail.map((t) =>
    [
      t.overview ? incident.name : kinds[t.kind],
      t.chain ? nets.get(t.chain).name : 'Supported networks',
      t.value,
    ].join(' · ')
  )
  const notes = scopeNotes(selection)
  const confirmed = items
    .filter((t) => t.status === 'success')
    .flatMap((t) => t.moves)
    .filter((m) => m.from !== m.to)
  const recipients = new Set(confirmed.filter((m) => m.from === q.value).map((m) => m.to))
  const senders = new Set(confirmed.filter((m) => m.to === q.value).map((m) => m.from))
  let summary =
    'Each step shows one transaction. Arrows show which way the funds moved. Amounts are in the original assets.'
  if (route) {
    summary =
      'The Ronin Bridge moves funds between networks. Two unauthorized withdrawals sent ' +
      quantity(items[0].moves[0]) +
      ' and then ' +
      quantity(route.origin) +
      ' to the same account. That account split the USDC between two others, which traded it for ETH.'
  } else if (q.kind === 'wallet' && !q.overview && (recipients.size || senders.size)) {
    summary =
      'In the confirmed transactions, the selected address ' +
      [
        senders.size &&
          'received funds ' +
            (senders.size === 1 ? 'from one address' : 'from ' + senders.size + ' addresses'),
        recipients.size &&
          'sent funds to ' + (recipients.size === 1 ? 'one address' : recipients.size + ' addresses'),
      ]
        .filter(Boolean)
        .join(' and ') +
      '.' +
      ([...senders].some((a) => recipients.has(a)) ? ' Some addresses both sent and received funds.' : '')
  } else if (steps.length === 1 && moves.length) {
    summary =
      steps[0].title +
      '. ' +
      (moves.length === 1
        ? 'Only one transfer is visible in this transaction.'
        : 'This transaction contains ' + count(moves.length, 'transfer') + '.')
  } else if (!moves.length)
    summary =
      'No transfers were identified in the selected transactions. The timeline shows the outcome and any fees.'
  return {
    title,
    source,
    filters,
    targets,
    notes,
    steps,
    networks,
    summary,
    finding: finding(selection),
    moves,
    route,
    incident,
    generated: stamp.format(new Date()),
    zone: stamp.resolvedOptions().timeZone,
    dates: start === end ? start : start + ' – ' + end,
    scope:
      (filters.length || loaded !== items.length
        ? steps.length + ' of ' + count(loaded, 'loaded transaction')
        : count(steps.length, 'transaction')) +
      ' · ' +
      count(moves.length, 'transfer'),
    groups: [...counts].map(([type, n]) => ({ type, n, name: groups[type] })),
    entries: [...book.entries.values()],
    partial: selection.more.length > 0 || selection.notices.length > 0 || counts.has('unverified'),
    subject: short(q.value),
  }
}

export async function downloadReport(selection) {
  const report = investigation(selection)
  const pdf = await createPdf(report)
  const { q } = selection
  const ref = q.overview ? 'ronin' : (q.demo ? 'exercise-' : '') + q.value.slice(0, 10)
  pdf.save('ariadne-report-' + ref + (report.filters.length ? '-selection' : '') + '.pdf')
}
