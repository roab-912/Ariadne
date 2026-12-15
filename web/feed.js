import { icon, esc, short, logo, mark, chainLogo, avatar } from './graphics.js'

export const kinds = { wallet: 'Wallet', transaction: 'Transaction', token: 'Token' }
export const categories = {
  all: 'Tout',
  transfer: 'Transferts',
  swap: 'Swaps',
  lp: 'Liquidité',
  bridge: 'Bridges',
  contract: 'Contrats',
}
export const glossary = {
  lp: [
    'Poche de liquidité (LP)',
    'Une réserve de tokens gérée par un smart contract. Les utilisateurs y déposent des actifs pour permettre des échanges et peuvent recevoir une part des frais. LP désigne aussi le fournisseur de liquidité.',
  ],
  swap: [
    'Swap',
    'Échange d’un actif contre un autre via un protocole. Un seul swap peut faire intervenir plusieurs poches de liquidité.',
  ],
  contract: [
    'Smart contract',
    'Programme déployé sur la blockchain. Il exécute des règles, par exemple pour prêter des tokens ou gérer une réserve.',
  ],
  bridge: [
    'Bridge',
    'Protocole qui relie deux réseaux. Une opération au départ peut donner lieu à un versement à l’arrivée. Ariadne vérifie si les deux événements Across concordent.',
  ],
  token: [
    'Token ERC-20',
    'Actif identifié par son contrat et son réseau. Deux tokens portant le même symbole ne sont pas forcément le même actif.',
  ],
  trace: [
    'Plafond par piste',
    'Maximum compatible avec le montant de départ et les étapes précédentes. Les pistes peuvent se recouper. Leurs plafonds ne s’additionnent pas.',
  ],
  activity: [
    'Activité observée',
    'Nombre de transactions par jour dans le fil filtré. Seules les données déjà chargées sont comptées.',
  ],
  gas: [
    'Frais d’exécution',
    'Gaz utilisé multiplié par le prix effectif du gaz. Les frais supplémentaires du réseau, notamment la publication sur une autre chaîne, ne sont pas inclus.',
  ],
}
export function info(id) {
  return `<button type="button" class="info" aria-label="Définition · ${glossary[id][0]}" data-tip="${id}">${icon('info', 15)}</button>`
}
export const copy = (text) =>
  `<button type="button" class="icon-btn copy" data-do="copy" data-text="${esc(text)}" aria-label="Copier ${esc(text)}" title="Copier">${icon('copy', 16)}</button>`
export const txId = (tx) => tx.chain + '-' + tx.hash
export const date = (tx) => new Date(typeof tx.time === 'number' ? tx.time * 1000 : tx.time)
export const day = (d) => d.toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric' })
export const clock = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
export const networkLabel = (net) => `<span class="network">${chainLogo(net.id, 16)}${net.name}</span>`
export const timestamp = (tx) => date(tx).getTime()

export function amount(raw, decimals) {
  // Format the decimal string directly, including sub-wei dust and uint256 quantities.
  const digits = raw.padStart((decimals || 0) + 1, '0')
  const integer = decimals ? digits.slice(0, -decimals) : digits
  const rest = decimals ? digits.slice(-decimals).replace(/0+$/, '') : ''
  return (
    integer.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') +
    (rest ? ',' + rest : '') +
    (decimals == null ? ' unités brutes' : '')
  )
}
export function quantity(m, exact = false, sign = '') {
  const full = amount(m.raw, m.decimals)
  const [whole, part] = full.split(',')
  let shown = full
  if (!exact && part?.length > 6) {
    shown = whole === '0' && /^0{6}/.test(part) ? '< 0,000001' : '≈ ' + whole + ',' + part.slice(0, 6)
  }
  const symbol = esc(m.symbol)
  return `<span class="amount" title="${esc(full)} ${symbol}${m.token ? ' · ' + m.token : ''}">${logo(m.symbol, 22)}<span>${sign}${esc(shown)} ${symbol}</span></span>`
}

function describe(tx, query) {
  const first = tx.moves[0]
  const op = tx.actions.find((a) => a.bridge) || tx.actions[0]
  if (tx.status === 'failed') return ['contract', 'Transaction échouée', 'contract']
  if (op?.evidence === 'Sortie du contrat')
    return tx.protocol === 'Bybit Safe'
      ? ['contract', 'Sortie du contrat', 'contract']
      : ['bridge', 'Retrait du bridge', 'bridge']
  if (op?.kind === 'swap') return ['swap', 'Swap', 'swap']
  if (op?.kind === 'add') return ['lp', 'Ajout de liquidité (LP)', 'lp']
  if (op?.kind === 'remove') return ['lp', 'Retrait de liquidité (LP)', 'lp']
  if (op?.kind === 'bridge') return ['bridge', op.bridge.fill ? 'Bridge reçu' : 'Bridge envoyé', 'bridge']
  if (op?.kind === 'contract') return ['contract', 'Smart contract', 'contract']
  if (!first) return ['transaction', 'Transaction', 'transfer']
  if (query.kind === 'wallet' && first.from !== first.to)
    return first.to === query.value
      ? ['in', 'Transfert reçu', 'transfer']
      : ['out', 'Transfert envoyé', 'transfer']
  return ['out', 'Transfert', 'transfer']
}
export const category = (tx, q) => describe(tx, q)[2]

function summary(tx, q, nets) {
  const m = tx.moves[0]
  if (!m) return tx.status === 'failed' ? 'Aucun transfert exécuté' : 'Aucun transfert natif ou ERC-20 décodé'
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
    const name = (id) => nets.get(id)?.name || 'Réseau ' + id
    return `${quantity(m)} <span class="route">${name(bridge.origin)} ${icon('arrow', 15)} ${name(bridge.destination)}</span>`
  }
  return amounts + (list.length > 2 ? `<span class="muted">+${list.length - 2}</span>` : '')
}

function party(tx, q, type, group) {
  if (tx.protocol) return `<span class="party">${mark(tx.protocol)} ${esc(tx.protocol)}</span>`
  const m = tx.moves[0]
  const address = tx.actions[0]?.address || (type === 'in' ? m?.from : m?.to) || tx.target
  if (!address) return ''
  const pre = group === 'transfer' && q.kind === 'wallet' ? (type === 'in' ? 'de' : 'vers') : ''
  return `<span class="party">${pre} ${avatar(address, 19)} <span class="mono">${short(address)}</span></span>`
}

function card(tx, q, nets) {
  const [type, title, group] = describe(tx, q)
  const net = nets.get(tx.chain)
  const tip = group === 'transfer' ? '' : info(group)
  return `<article class="event ${type}">
    <div class="rail"><span>${icon(type, 21)}</span></div>
    <div class="card" data-do="details" data-id="${txId(tx)}">
      <div class="event-top">
        <h3><button data-do="details" data-id="${txId(tx)}">${title}</button>${tip}</h3>
        ${party(tx, q, type, group)}
        <div class="event-meta">${networkLabel(net)}<time>${clock(date(tx))}</time></div>
      </div>
      <div class="event-bottom">
        <div class="amounts">${summary(tx, q, nets)}</div>
        <div class="hash mono">${short(tx.hash)} ${copy(tx.hash)}</div>
      </div>
      ${tx.moves[0]?.ceiling ? `<div class="ceiling">Plafond de cette piste ${info('trace')} ${amount(tx.moves[0].ceiling, tx.moves[0].decimals)} ${esc(tx.moves[0].symbol)}</div>` : ''}
      ${tx.status === 'unverified' ? '<small>Reçu non vérifié</small>' : ''}
    </div>
  </article>`
}

export function timeline(items, query, nets) {
  let prev = ''
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  return items
    .map((tx) => {
      const d = date(tx),
        key = day(d)
      const weekday = d.toLocaleDateString('fr-FR', { weekday: 'long' })
      const name =
        key === day(today)
          ? 'Aujourd’hui'
          : key === day(yesterday)
            ? 'Hier'
            : weekday[0].toUpperCase() + weekday.slice(1)
      const label = key === prev ? '' : `<div class="day"><span></span>${name}<small>${key}</small></div>`
      prev = key
      return label + card(tx, query, nets)
    })
    .join('')
}

export function entities(items, q) {
  const nodes = new Map()
  function record(address, direction, tx) {
    if (!address || address === q.value) return
    if (!nodes.has(address)) nodes.set(address, { address, txs: new Set(), flow: direction, protocol: null })
    const node = nodes.get(address)
    if (node.flow !== direction) node.flow = 'both'
    node.txs.add(txId(tx))
    if (tx.actions.some((a) => a.address === address) || tx.target === address) node.protocol ||= tx.protocol
    node.count = node.txs.size
  }
  for (const tx of items) {
    for (const m of tx.moves) {
      if (q.kind === 'wallet') {
        if (m.to === q.value) record(m.from, 'in', tx)
        if (m.from === q.value) record(m.to, 'out', tx)
      } else {
        record(m.from, 'in', tx)
        record(m.to, 'out', tx)
      }
    }
    if (!tx.moves.length && tx.status === 'success') record(tx.target, 'out', tx)
  }
  // An incident can also contain exchanges made by the two intermediaries.
  if (q.overview && q.case_id === 'ronin') {
    const parents = new Map()
    for (const tx of items.filter((t) => t.actions.some((a) => a.kind === 'swap'))) {
      if (!parents.has(tx.caller)) parents.set(tx.caller, parents.size)
      const side = parents.get(tx.caller)
      if (!nodes.has(tx.caller)) {
        record(tx.caller, 'both', tx)
        nodes.get(tx.caller).detached = true
      }
      const parent = nodes.get(tx.caller)
      parent.coords = [side === 0 ? 66 : 324, 102]
      record(tx.target, 'both', tx)
      const protocol = nodes.get(tx.target)
      protocol.parent = parent.coords
      protocol.coords = [side === 0 ? 97 : 293, 230]
    }
    if (parents.size) {
      const free = [
        [195, 37],
        [324, 102],
      ]
      for (const node of nodes.values()) if (!node.coords) node.coords = node.protocol ? free[0] : free[1]
    }
  }
  return [...nodes.values()]
    .sort((a, b) => b.count - a.count || Number(!!b.protocol) - Number(!!a.protocol))
    .slice(0, 6)
}

const colors = { 1: '#637eef', 42161: '#32a8e8', 8453: '#1853ee', 137: '#9459e8', 10: '#fd5462' }
export function breakdown(items, nets, chain) {
  const rows = [...nets.values()]
    .map((n) => ({ ...n, count: items.filter((i) => i.chain === n.id).length }))
    .filter((n) => n.count)
    .sort((a, b) => b.count - a.count)
  const pct = (n) => (100 * n.count) / items.length
  return `<div class="panel-title"><h2>Répartition par réseau</h2>${chain ? '<button class="link" data-do="chain" data-value="0">Effacer</button>' : ''}</div>
    <div class="stack">${rows.map((n) => `<span style="flex:${n.count};background:${colors[n.id]}"></span>`).join('')}</div>
    <div class="net-list">${rows.map((n) => `<button data-do="chain" data-value="${n.id}" aria-pressed="${chain === n.id}">${chainLogo(n.id, 21)}${n.name}<b>${n.count}</b><span>${pct(n).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %</span></button>`).join('')}</div>`
}

export function evolution(items) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Math.max(...items.map(timestamp)))
    d.setDate(d.getDate() + i - 6)
    return { d, count: items.filter((t) => day(date(t)) === day(d)).length }
  })
  const max = Math.max(...days.map((t) => t.count), 1)
  return `<div class="panel-title"><h2>Activité sur 7 jours ${info('activity')}</h2></div>
    <div class="bars">${days.map(({ d, count }) => `<div title="${day(d)} · ${count}"><strong>${count}</strong><span style="height:${2 + (count / max) * 62}px"></span>${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</div>`).join('')}</div>`
}
