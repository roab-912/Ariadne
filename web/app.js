import { icon, esc, short, chainLogo, avatar, diagram, mark } from './graphics.js'
import { branchView, roninView } from './branches.js'
import {
  kinds,
  categories,
  glossary,
  info,
  copy,
  txId,
  category,
  date,
  day,
  clock,
  timestamp,
  networkLabel,
  quantity,
  amount,
  timeline,
  entities,
  breakdown,
  evolution,
} from './feed.js'

const $ = (sel) => document.querySelector(sel)
const dialog = $('#dialog'),
  field = $('#query'),
  tooltip = $('#tooltip')
const { networks, examples, cases } = await fetch('/api/config').then((r) => r.json())
const incident = (q) => cases.find((c) => c.id === q?.case_id)
const offline = (q) => q.demo || !!incident(q)
const reference = (q) => ({
  kind: q.kind,
  chain: q.chain,
  value: q.value,
  demo: q.demo,
  case_id: q.case_id,
  overview: q.overview,
})
const nets = new Map(networks.map((n) => [n.id, n]))
const defaults = (q = {}) => ({
  type: 'all',
  chain: 0,
  order: q.case_id ? 'asc' : 'desc',
  period: 0,
  asset: '',
  party: '',
})
let kind = 'wallet',
  chain = 0,
  keys = {},
  history = [],
  favorites = [],
  path = [],
  filters = defaults()
let active,
  nodes = [],
  visible = [],
  currentTx,
  toastTimer,
  sampleInput = false
const isValid = (type, v) => (type === 'transaction' ? /^0x[0-9a-f]{64}$/ : /^0x[0-9a-f]{40}$/).test(v)
const same = (a, b) =>
  a.kind === b.kind &&
  a.chain === b.chain &&
  a.value === b.value &&
  a.demo === b.demo &&
  a.case_id === b.case_id
const keyFor = (id) => keys[id] || keys[0] || ''
try {
  favorites = JSON.parse(localStorage.getItem('ariadne.favorites') || '[]')
    .filter(
      (q) =>
        Object.hasOwn(kinds, q.kind) &&
        typeof q.value === 'string' &&
        isValid(q.kind, q.value) &&
        (q.chain === 0 || nets.has(q.chain)) &&
        typeof q.demo === 'boolean' &&
        (!q.case_id || incident(q))
    )
    .map(reference)
} catch {
  favorites = []
}
document.querySelectorAll('[data-icon]').forEach((i) => (i.outerHTML = icon(i.dataset.icon)))

function toast(s) {
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 2800)
  const el = $('#toast')
  ;(dialog.open ? dialog : document.body).append(el)
  el.textContent = s
  el.hidden = false
}
function hideTip() {
  tooltip.hidden = true
  document.querySelector('[aria-describedby="tooltip"]')?.removeAttribute('aria-describedby')
}
function showTip(btn) {
  hideTip()
  const [title, description] = glossary[btn.dataset.tip]
  ;(dialog.open ? dialog : document.body).append(tooltip)
  tooltip.innerHTML = `<strong>${title}</strong>${description}`
  btn.setAttribute('aria-describedby', 'tooltip')
  tooltip.hidden = false
  const { left, top, bottom } = btn.getBoundingClientRect()
  tooltip.style.left = Math.max(12, Math.min(innerWidth - tooltip.offsetWidth - 12, left - 28)) + 'px'
  tooltip.style.top = (top > tooltip.offsetHeight + 16 ? top - tooltip.offsetHeight - 9 : bottom + 9) + 'px'
}
for (const type of ['pointerover', 'focusin'])
  document.addEventListener(type, (e) => {
    const btn = e.target.closest('[data-tip]')
    if (btn) showTip(btn)
  })
for (const type of ['pointerout', 'focusout'])
  document.addEventListener(type, (e) => {
    const btn = e.target.closest('[data-tip]')
    if (btn && !btn.contains(e.relatedTarget)) hideTip()
  })
window.addEventListener('scroll', hideTip, true)
window.addEventListener('resize', hideTip)
function closeMenus() {
  for (const name of ['kind', 'network']) {
    $('#' + name + 'Menu').hidden = true
    $('#' + name).setAttribute('aria-expanded', 'false')
  }
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!tooltip.hidden) e.preventDefault()
    hideTip()
    closeMenus()
  }
})
function modal(title, html, style = '') {
  hideTip()
  document.body.append(tooltip, $('#toast'))
  dialog.className = style
  dialog.innerHTML = `<div class="modal-title"><h2 id="modal-title">${title}</h2><button class="icon-btn" data-do="close" aria-label="Fermer">${icon('x', 22)}</button></div><div class="content">${html}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
dialog.addEventListener('close', () => {
  hideTip()
  document.body.append(tooltip, $('#toast'))
  dialog.replaceChildren()
})
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  }
})

function updateSearch() {
  const net = nets.get(chain)
  const stack = `<span class="overlap">${[1, 42161, 137].map((id) => chainLogo(id, 21)).join('')}</span>`
  const choice = (action, id, label, ticked) =>
    `<button type="button" data-do="${action}" data-value="${id}">${label}${ticked ? icon('check', 16) : ''}</button>`
  $('#kind').innerHTML = icon(kind, 19) + kinds[kind] + icon('down', 16)
  $('#kindMenu').innerHTML = Object.entries(kinds)
    .map(([k, label]) => choice('pickkind', k, icon(k) + label, kind === k))
    .join('')
  $('#network').innerHTML =
    (net ? chainLogo(net.id, 21) + net.name : stack + 'Tous les réseaux') + icon('down', 16)
  $('#networkMenu').innerHTML =
    choice('picknet', 0, icon('layers') + 'Tous les réseaux', !chain) +
    networks.map((n) => choice('picknet', n.id, chainLogo(n.id) + n.name, n.id === chain)).join('')
  field.placeholder = {
    wallet: 'Adresse du wallet (0x…)',
    token: 'Adresse du contrat ERC-20 (0x…)',
    transaction: 'Hash de transaction (0x…)',
  }[kind]
  field.setAttribute('aria-label', field.placeholder)
  $('#search-error').hidden = true
}

function start(q, drill = false) {
  if (!offline(q) && !(q.chain ? keyFor(q.chain) : Object.keys(keys).length)) {
    return keyDialog(q, drill)
  }
  dialog.close()
  active?.abort.abort()
  const item = {
    q,
    items: new Map(),
    pages: new Map(),
    warnings: new Set(),
    errors: new Map(),
    abort: new AbortController(),
  }
  if (!drill) path = []
  path.push(q)
  active = item
  filters = defaults(q)
  kind = q.kind
  chain = q.chain
  field.value = q.value
  sampleInput = q.demo
  updateSearch()
  const entry = reference(q)
  history = [entry, ...history.filter((h) => !same(h, entry))].slice(0, 30)
  window.scrollTo(0, 0)
  load(item, false)
}

async function load(state, more) {
  const { q, abort, items, warnings, pages, errors } = state
  state.loading = true
  render()
  const ids = more ? [...pages.keys()] : q.chain ? [q.chain] : [...nets.keys()]
  // Bound concurrency for multi-network searches.
  async function worker() {
    while (ids.length && !abort.signal.aborted) {
      const id = ids.shift()
      const key = offline(q) ? '' : keyFor(id)
      if (!offline(q) && !key) {
        errors.set(id, 'Clé manquante.')
        continue
      }
      const args = { ...reference(q), chain: id, key, trace: q.trace, pages: pages.get(id) }
      try {
        const res = await fetch('/api/activity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(args),
          signal: abort.signal,
        })
        const data = await res.json()
        if (!res.ok) {
          errors.set(id, data.message)
          continue
        }
        errors.delete(id)
        pages.delete(id)
        if (Object.keys(data.next).length) pages.set(id, data.next)
        for (const warning of data.warnings) warnings.add(nets.get(id).name + ' · ' + warning)
        for (const tx of data.items) {
          const prev = items.get(txId(tx))
          if (prev) {
            const seen = new Set(prev.moves.map((m) => m.id))
            prev.moves.push(...tx.moves.filter((m) => !seen.has(m.id)))
            if (prev.status === 'unverified' && tx.status === 'success')
              items.set(txId(tx), { ...tx, moves: prev.moves })
          } else items.set(txId(tx), tx)
        }
        if (!offline(q) && state === active) render()
      } catch {
        if (!abort.signal.aborted) errors.set(id, 'Impossible de joindre le serveur local.')
      }
    }
  }
  await Promise.all([worker(), worker()])
  state.loading = false
  if (state === active) render()
}

function demo(k = 'wallet', net = 0) {
  start({ kind: k, value: examples[k], chain: net, demo: true })
}
function openCase(id) {
  const c = cases.find((c) => c.id === id)
  start({ kind: 'wallet', value: c.wallet, chain: 1, demo: false, case_id: id, overview: true })
}
function caseList() {
  return cases
    .map(
      (
        c
      ) => `<button data-do="case" class="case-choice" data-value="${c.id}" aria-pressed="${active.q.case_id === c.id}">
    ${mark(c.name, 29)}<span>${c.name}<small>${c.date} · Ethereum</small></span>${icon('right', 17)}</button>`
    )
    .join('')
}
function library() {
  modal(
    'Incidents historiques',
    `<p>Extraits vérifiables des mouvements sur Ethereum. Le fil s’ouvre sur le retrait initial, puis présente les opérations suivantes dans l’ordre des blocs. Les autres réseaux et le devenir intégral des fonds ne sont pas couverts.</p>
    ${caseList()}<p class="archive-note">Données de transaction issues de Blockscout. Les dossiers locaux ne consomment pas vos crédits API.</p>
    <div class="actions"><button class="link" data-do="live">Rechercher en direct</button><button class="outline" data-do="keys">Clés API</button></div>`
  )
}
$('#search').addEventListener('submit', (e) => {
  e.preventDefault()
  const value = field.value.trim().toLowerCase()
  if (!isValid(kind, value)) {
    const err = $('#search-error')
    err.textContent = `${field.placeholder} · 0x suivi de ${kind === 'transaction' ? 64 : 40} caractères hexadécimaux attendus.`
    err.hidden = false
    field.focus()
    return
  }
  start({ kind, value, chain, demo: sampleInput })
})
field.addEventListener('input', () => {
  sampleInput = false
  $('#search-error').hidden = true
  if (/^0x[0-9a-f]{64}$/i.test(field.value.trim())) {
    kind = 'transaction'
    updateSearch()
  }
})

const assetId = (tx, m) => tx.chain + '-' + (m.token || 'native')
function render() {
  const { q, items, pages, loading, warnings, errors } = active
  const fav = favorites.some((h) => same(h, q))
  const f = filters
  const c = incident(q)
  const extra = !!(f.chain || f.period || f.asset || f.party || f.order !== defaults(q).order)
  $('#mode').classList.toggle('live', !offline(q))
  $('#mode').textContent = c ? 'Cas réels' : q.demo ? 'Exercice' : 'Alchemy'
  $('#case-bar').hidden = !c
  $('#case-bar').innerHTML = c
    ? `<button data-do="mode" class="case-name">${mark(c.name, 28)}${c.name}${icon('down', 16)}</button>
    <div>${c.summary} <a class="link" href="${c.source}" target="_blank" rel="noreferrer">${c.publisher} ${icon('external', 12)}</a></div>
    ${
      q.overview
        ? `<button class="outline" data-do="case-path" ${loading ? 'disabled' : ''}>${icon('graph', 16)}Voir le parcours</button>`
        : `<button class="outline" data-do="case" data-value="${c.id}">Revoir le dossier</button>`
    }`
    : ''
  $('#heading').innerHTML = `<h1>Fil d’Ariane</h1>
    <div class="identity">${q.kind === 'wallet' ? avatar(q.value, 24) : icon(q.kind, 21)}<span class="mono">${short(q.value)}</span>${copy(q.value)}
      <button class="icon-btn favorite" data-do="favorite" aria-label="${fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}" aria-pressed="${fav}">${icon('star', 18)}</button>
    </div>
    <div class="heading-tools">
      <button class="outline mobile-map" data-do="expand" aria-label="Carte des flux">${icon('graph')}</button>
      <button class="outline ${extra ? 'on' : ''}" data-do="filter">${icon('filter', 17)}Filtres</button>
      <button class="outline export" data-do="export" title="Exporter les opérations visibles en JSON" aria-label="Exporter en JSON">${icon('download', 17)}</button>
    </div>`
  const base = [...items.values()].filter(
    (tx) =>
      (!q.fingerprint ||
        tx.actions.some((a) => a.bridge?.fingerprint === q.fingerprint && a.bridge.fill === q.fill)) &&
      (!f.period || timestamp(tx) > Date.now() - f.period * 86400000) &&
      (!f.asset || tx.moves.some((m) => assetId(tx, m) === f.asset)) &&
      (!f.party || tx.moves.some((m) => [m.from, m.to].includes(f.party)) || tx.target === f.party)
  )
  const matches = base.filter((tx) => !f.chain || f.chain === tx.chain)
  visible = matches
    .filter((tx) => f.type === 'all' || category(tx, q) === f.type)
    .sort(
      (a, b) =>
        (f.order === 'asc' ? 1 : -1) *
        (timestamp(a) - timestamp(b) ||
          (a.chain === b.chain ? a.block - b.block || (a.index ?? 0) - (b.index ?? 0) : a.chain - b.chain))
    )
  const filterBar = $('#filters')
  filterBar.innerHTML = Object.entries(categories)
    .map(
      ([k, name]) =>
        `<button data-do="category" aria-pressed="${f.type === k}" data-value="${k}">${name}${k === 'all' ? `<span>${matches.length}</span>` : ''}</button>`
    )
    .join('')
  const notes = []
  if (f.party) notes.push(`Contrepartie · ${short(f.party)}`)
  if (f.chain) notes.push(nets.get(f.chain).name)
  if (f.asset) notes.push('Actif sélectionné')
  if (f.period) notes.push(f.period + ' j')
  if (f.order !== defaults(q).order)
    notes.push(f.order === 'asc' ? 'Du plus ancien au plus récent' : 'Du plus récent au plus ancien')
  const problems = [...errors]
    .map(([id, e]) => nets.get(id).name + ' · ' + esc(e))
    .concat([...warnings].map(esc))
  $('#notice').innerHTML =
    (extra
      ? `<div class="note">${notes.join(' · ')} <button class="link" data-do="reset">Réinitialiser</button></div>`
      : '') +
    (loading ? '<div class="note busy">Lecture des opérations…</div>' : '') +
    (problems.length
      ? `<div class="note warn">${problems.join('<br>')} <button class="link" data-do="keys">Clés API</button> <button class="link" data-do="retry">Réessayer</button></div>`
      : '')
  $('#path').hidden = path.length < 2
  $('#path').innerHTML =
    `<div class="crumbs">${path.map((step, k) => `<button data-do="step" data-idx="${k}">${icon(step.kind, 16)}${short(step.value)} ${step.chain ? chainLogo(step.chain, 16) : ''}</button>`).join(icon('right', 14))}</div>` +
    (q.trace
      ? `<p>${q.trace.backward ? 'Entrées antérieures' : 'Sorties ultérieures'} du même actif autour de ${short(q.trace.hash)}. Pistes possibles, sans preuve de provenance. ${info('trace')}</p>`
      : '') +
    (q.fingerprint ? '<p>Correspondance Across recherchée dans les reçus chargés de ce wallet.</p>' : '')
  let empty = q.fingerprint
    ? 'Aucun événement correspondant dans les reçus chargés.'
    : q.trace
      ? 'Aucune piste compatible dans les données chargées.'
      : q.kind === 'transaction'
        ? 'Transaction introuvable.'
        : 'Aucun mouvement trouvé.'
  if (extra || f.type !== 'all') empty = 'Aucune opération pour ces filtres.'
  if (errors.size && !items.size) empty = 'Données indisponibles pour cette recherche.'
  $('#feed').innerHTML =
    timeline(visible, q, nets) +
    (!visible.length && !loading
      ? `<div class="empty">${empty}
      ${extra || f.type !== 'all' ? '<button class="link" data-do="reset">Réinitialiser les filtres</button>' : ''}
      ${q.demo && path.length === 1 && !items.size ? '<button class="link" data-do="keys">Analyser des données réelles</button>' : ''}</div>`
      : '') +
    (pages.size
      ? `<button class="outline more" data-do="more" ${loading ? 'disabled' : ''}>Charger la suite ${icon('down', 16)}</button>`
      : '') +
    (visible.length
      ? `<footer>${visible.length} opération${visible.length > 1 ? 's' : ''} · ${c ? 'Extrait historique de Blockscout' : q.demo ? 'Données fictives' : 'Données chargées auprès d’Alchemy'} · Heures locales</footer>`
      : '')
  nodes = entities(visible, q)
  const sampleFlow = q.demo && visible.some((tx) => tx.hash === examples.split)
  $('#graph').innerHTML =
    diagram(nodes, q.value, q.kind) +
    (sampleFlow
      ? `<button data-do="sample-flow" class="sample-flow">${icon('graph', 18)}Voir le parcours de 100 USDC ${icon('arrow', 17)}</button>`
      : '')
  $('#breakdown').hidden = !c && !visible.length
  $('#evolution').hidden = !visible.length || !!c
  if (c) {
    $('#breakdown').innerHTML =
      `<div class="panel-title"><h2>Incidents historiques</h2>${icon('history', 18)}</div><div class="case-list">${caseList()}</div>`
  } else if (visible.length) {
    $('#breakdown').innerHTML = breakdown(
      base.filter((t) => f.type === 'all' || category(t, q) === f.type),
      nets,
      f.chain
    )
    $('#evolution').innerHTML = evolution(visible)
  }
}

function keyDialog(next = null, drill = false) {
  function input(id) {
    return `<input type="password" name="key${id}" id="key${id}" autocomplete="off" minlength="8" maxlength="128" pattern="[a-zA-Z0-9_\\-]+" placeholder="${keys[id] ? 'Clé enregistrée pour cet onglet' : id ? 'Utiliser la clé commune' : 'Clé de votre application Alchemy'}">`
  }
  modal(
    'Clés API',
    `<p>${next ? 'Cette analyse nécessite une clé Alchemy. ' : ''}Utilisez une clé commune pour les cinq réseaux ou renseignez une clé par réseau.</p>
    <form id="keyForm" autocomplete="off">
      <label>Clé Alchemy ${input(0)}</label>
      <details><summary>Clés par réseau</summary>${networks.map((n) => `<label>${n.name}${input(n.id)}</label>`).join('')}</details>
      <p>Les clés restent en mémoire dans cet onglet. Le serveur local les transmet uniquement à Alchemy. Ne saisissez jamais une clé privée de wallet.</p>
      <p id="key-error" role="alert"></p>
      <div class="actions">${Object.keys(keys).length ? '<button type="button" class="link" data-do="forget">Effacer les clés</button>' : '<a class="link" target="_blank" rel="noreferrer" href="https://dashboard.alchemy.com/">Accéder à Alchemy ↗</a>'}
      <button class="primary">${next ? 'Tracer' : 'Enregistrer'}</button></div>
    </form>`
  )
  $('#keyForm').onsubmit = (e) => {
    e.preventDefault()
    const proposed = { ...keys }
    for (const id of [0, ...nets.keys()]) {
      const key = $('#key' + id).value.trim()
      if (key) proposed[id] = key
    }
    if (!Object.keys(proposed).length || (next?.chain && !(proposed[next.chain] || proposed[0]))) {
      $('#key-error').textContent = 'Ajoutez une clé pour le réseau demandé.'
      return
    }
    keys = proposed
    if (next) start(next, drill)
    else {
      dialog.close()
      if (offline(active.q) && field.value === active.q.value) {
        field.value = ''
        sampleInput = false
        field.focus()
      }
      toast('Clés enregistrées pour cet onglet.')
    }
  }
}

function filterDialog() {
  const assets = new Map([['', 'Tous les actifs']])
  for (const tx of active.items.values())
    for (const m of tx.moves) {
      assets.set(
        assetId(tx, m),
        m.symbol + ' · ' + nets.get(tx.chain).name + (m.token ? ' · ' + short(m.token) : '')
      )
    }
  function select(name, label, options) {
    return `<label>${label}<select name="${name}">${options.map(([id, text]) => `<option value="${id}" ${filters[name] === id ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`
  }
  modal(
    'Filtres du fil',
    `<form id="f-form">
    ${select('chain', 'Réseau', [[0, 'Tous les réseaux'], ...networks.map((n) => [n.id, n.name])])}
    ${select('asset', 'Actif', [...assets])}
    ${select('period', 'Période', [
      [0, 'Tout le fil chargé'],
      [1, '24 heures'],
      [7, '7 jours'],
      [30, '30 jours'],
    ])}
    ${select('order', 'Ordre', [
      ['desc', 'Plus récent en premier'],
      ['asc', 'Plus ancien en premier'],
    ])}
    <label>Contrepartie<input name="party" value="${filters.party}" placeholder="Adresse 0x…" pattern="0x[a-fA-F0-9]{40}"></label>
    <div class="actions"><button type="button" class="link" data-do="reset">Réinitialiser</button><button class="primary">Appliquer</button></div>
  </form>`
  )
  $('#f-form').onsubmit = (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    filters = { ...filters, ...f, party: f.party.toLowerCase(), chain: +f.chain, period: +f.period }
    dialog.close()
    render()
  }
}

function addressLink(v, tx, type = 'wallet') {
  if (!v) return '—'
  return `<span class="address"><button class="link mono" title="${v}" data-do="explore" data-value="${v}" data-kind="${type}" data-chain="${tx.chain}">${short(v)}</button>${copy(v)}</span>`
}

function describeBridge(a, i) {
  const b = a.bridge
  if (!b) return ''
  const match = [...active.items.values()].find((tx) =>
    tx.actions.some((op) => op.bridge?.fingerprint === b.fingerprint && op.bridge.fill !== b.fill)
  )
  const id = b.fill ? b.origin : b.destination
  const label = b.fill ? 'dépôt' : 'versement'
  return `<div class="bridge-details">
    <strong>${nets.get(b.origin)?.name || b.origin} → ${nets.get(b.destination)?.name || b.destination}</strong>
    <p>Identifiant Across ${b.deposit} · ${b.fill ? 'Versement' : 'Dépôt'} observé.</p>
    ${
      match
        ? `<button class="outline" data-do="details" data-id="${txId(match)}">Voir le ${label} correspondant ${icon('arrow')}</button>`
        : nets.has(id)
          ? `<p>Autre étape non observée dans le fil.</p><button class="outline" data-do="cross" data-idx="${i}">Chercher le ${label} sur ${nets.get(id).name}</button>`
          : 'Réseau non pris en charge.'
    }
  </div>`
}

function details(tx) {
  currentTx = tx
  const net = nets.get(tx.chain)
  const demo = active.q.demo
  const state = { success: 'Confirmée', failed: 'Échec', unverified: 'Reçu non vérifié' }[tx.status]
  const operation = (a) =>
    ({
      swap: 'Swap',
      add: 'Ajout de liquidité (LP)',
      remove: 'Retrait de liquidité (LP)',
      contract: 'Smart contract',
      bridge: 'Bridge',
    })[a.kind]
  const txSearch = `<button class="outline" data-do="explore" data-kind="transaction" data-value="${tx.hash}" data-chain="${tx.chain}">${active.q.case_id ? 'Isoler la transaction' : 'Tous les mouvements'} ${icon('arrow')}</button>`
  modal(
    'Détail de la transaction',
    `
    <div class="detail-head">${networkLabel(net)}${demo ? 'Démonstration · ' : ''}${state}</div>
    <div class="full-hash mono">${tx.hash}${copy(tx.hash)}</div>
    <p>${day(date(tx))} à ${clock(date(tx))} · Bloc ${tx.block.toLocaleString('fr-FR')} ${tx.index == null ? '' : '· Position ' + tx.index}</p>
    <dl><dt>Initiateur</dt><dd>${addressLink(tx.caller, tx)}</dd>
      <dt>Destination</dt><dd>${addressLink(tx.target, tx)}</dd>
      ${tx.fee ? `<dt>Frais d’exécution ${info('gas')}</dt><dd>${amount(tx.fee, 18)} ${net.native}</dd>` : ''}</dl>
    ${tx.actions
      .map(
        (
          a,
          i
        ) => `<div class="signal"><strong>${operation(a)} ${info(['add', 'remove'].includes(a.kind) ? 'lp' : a.kind)}</strong>
      <div>${esc(a.evidence)} · ${addressLink(a.address, tx)}</div>${describeBridge(a, i)}</div>`
      )
      .join('')}
    <h3>${active.q.kind === 'transaction' ? 'Mouvements décodés' : 'Mouvements du fil'}</h3>
    ${
      tx.moves
        .map(
          (m, i) => `<div class="move">
      ${quantity(m, true)}
      ${m.token ? `<div>Contrat du token ${info('token')} ${addressLink(m.token, tx, 'token')}</div>` : ''}
      <div class="parties">${addressLink(m.from, tx)} ${icon('arrow', 15)} ${addressLink(m.to, tx)}</div>
      ${m.ceiling ? `<div>Plafond ${info('trace')} ${amount(m.ceiling, m.decimals)} ${esc(m.symbol)}</div>` : ''}
      <div class="trace-actions">
        <button class="outline" data-do="branches" data-idx="${i}" ${/^0x0+$/.test(m.to) ? 'disabled' : ''}>${icon('graph', 15)}Parcours</button>
        <button class="outline" data-do="backward" data-idx="${i}" ${/^0x0+$/.test(m.from) ? 'disabled' : ''}>Remonter à la source</button>
        <button class="outline" data-do="forward" data-idx="${i}" ${/^0x0+$/.test(m.to) ? 'disabled' : ''}>Suivre les fonds ${icon('arrow', 15)}</button>
      </div>
    </div>`
        )
        .join('') || '<p>Aucun mouvement de fonds décodé.</p>'
    }
    <p>${active.q.case_id ? 'Extrait historique. Le parcours et les pistes restent limités aux transferts documentés dans ce dossier.' : active.q.kind === 'transaction' ? 'Valeur native, transferts internes disponibles et journaux ERC-20.' : 'Seuls les mouvements correspondant à la recherche figurent ici.'}</p>
    <div class="actions">${active.q.kind === 'transaction' ? '' : txSearch}
      ${demo ? '' : `<a class="link" href="${net.explorer}/tx/${tx.hash}" target="_blank" rel="noreferrer">Explorateur ${icon('external', 15)}</a>`}</div>`,
    'drawer'
  )
}

async function showBranches(tx, m) {
  const { chain, block, hash, index } = tx
  const demo = active.q.demo
  const trace = { hash, block, index, backward: false, token: m.token, limit: m.ceiling || m.raw }
  const args = {
    kind: 'wallet',
    value: m.to,
    chain,
    trace,
    demo,
    case_id: active.q.case_id,
    key: offline(active.q) ? '' : keyFor(chain),
  }
  const abort = new AbortController()
  modal(
    'Parcours des fonds',
    '<div class="empty" role="status">Recherche des sorties et des points de regroupement…</div>',
    'branches'
  )
  dialog.addEventListener('close', () => abort.abort(), { once: true })
  const content = $('dialog .content')
  try {
    const res = await fetch('/api/flow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: abort.signal,
    })
    const data = await res.json()
    if (res.ok && args.case_id) data.warnings.push('Extrait historique limité aux mouvements du dossier.')
    content.innerHTML = res.ok
      ? branchView(data, tx, m, nets.get(chain), demo)
      : `<p>${esc(data.message)}</p>`
  } catch {
    content.textContent = 'Impossible de calculer le parcours.'
  }
}

function trace(index, backward) {
  const { chain, block, hash, index: position, moves } = currentTx
  const m = moves[index]
  const trace = { hash, block, index: position, backward, token: m.token, limit: m.ceiling || m.raw }
  start(
    {
      kind: 'wallet',
      value: backward ? m.from : m.to,
      demo: active.q.demo,
      case_id: active.q.case_id,
      chain,
      trace,
    },
    true
  )
}
function saved(type) {
  const fav = type === 'favorites'
  const list = fav ? favorites : history
  modal(
    fav ? 'Favoris' : 'Historique',
    `<p>${fav ? 'Adresses et transactions conservées dans ce navigateur.' : 'Recherches de cet onglet, de la plus récente à la plus ancienne.'}</p>
    ${
      list
        .map(
          (q, i) => `<div class="saved">
      <button data-do="open" data-type="${type}" data-idx="${i}">${icon(q.kind, 22)}
      <span>${kinds[q.kind]} · ${short(q.value)}<small>${nets.get(q.chain)?.name || 'Tous les réseaux'}${q.demo ? ' · Exercice' : incident(q) ? ' · ' + incident(q).name : ''}</small></span>${icon('right')}</button>
      ${fav ? `<button class="icon-btn" data-do="remove" data-idx="${i}" aria-label="Retirer ce favori">${icon('x')}</button>` : ''}
    </div>`
        )
        .join('') || '<div class="empty">Aucune recherche enregistrée</div>'
    }
    ${fav || !list.length ? '' : '<button class="link" data-do="clear-history">Vider l’historique</button>'}`
  )
}
function storeFavorites() {
  try {
    localStorage.setItem('ariadne.favorites', JSON.stringify(favorites))
  } catch {
    toast('Stockage local indisponible. Favoris temporaires.')
  }
}
function guide() {
  modal(
    'Guide d’utilisation',
    `<h3>Explorer une adresse</h3>
    <p>Configurez votre clé Alchemy dans « Clés API ». Sélectionnez Wallet, Transaction ou Token et collez une adresse publique ou un hash. Un token se recherche par son contrat sur le réseau choisi.</p>
    <h3>Lire le fil</h3>
    <p>Chaque carte regroupe les transferts d’une transaction. Ouvrez-la pour lire les événements détectés. Un événement de swap peut provenir de tout protocole compatible. Vérifiez le contrat avant d’attribuer un nom à un actif.</p>
    <h3>Suivre les fonds</h3>
    <p>Suivez les sorties du destinataire après un transfert, ou remontez les entrées de l’expéditeur. Les recherches portent sur le même actif et le même réseau. Un rapprochement chronologique ne prouve pas l’origine des fonds.</p>
    <p>La carte représente les six contreparties les plus fréquentes. Pour un token ou une transaction, les flèches vont des émetteurs vers le centre et du centre vers les destinataires. Seules les pages chargées alimentent les graphiques.</p>
    <h3>Séparations et regroupements</h3>
    <button class="link" data-do="demo">Exercice fictif de 100 USDC répartis en deux branches</button>
    <p>Ouvrez une opération puis choisissez « Parcours » sur le mouvement voulu. La carte répartit son montant entre les premières sorties et recherche les destinataires communs. Cette simulation consulte au maximum sept historiques par réseau et les reçus de la première page.</p>
    <h3>Limites</h3>
    <p>Les historiques couvrent les transferts natifs et ERC-20, ainsi que les transferts internes sur Ethereum, Base et Polygon. Le lien entre deux réseaux nécessite des événements Across compatibles dans les reçus chargés.</p>
    ${Object.values(glossary)
      .map(([title, desc]) => `<h3>${title}</h3><p>${desc}</p>`)
      .join('')}`
  )
}

function download() {
  const blob = new Blob(
    [
      JSON.stringify(
        { query: active.q, items: visible, warnings: [...active.warnings], errors: [...active.errors] },
        null,
        2
      ),
    ],
    { type: 'application/json' }
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'ariadne-' + (active.q.demo ? 'demo-' : '') + active.q.value.slice(0, 10) + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
document.addEventListener('click', async (e) => {
  const tip = e.target.closest('[data-tip]')
  if (tip) {
    showTip(tip)
    return
  }
  hideTip()
  const btn = e.target.closest('[data-do]')
  const { do: cmd, value, idx, id } = btn?.dataset || {}
  if (cmd === 'network' || cmd === 'kind') {
    const menu = $('#' + cmd + 'Menu')
    const open = menu.hidden
    closeMenus()
    menu.hidden = !open
    btn.setAttribute('aria-expanded', String(open))
    return
  }
  closeMenus()
  const q = active.q
  switch (cmd) {
    case 'pickkind':
      if (sampleInput) field.value = examples[value]
      kind = value
      updateSearch()
      field.select()
      break
    case 'picknet':
      chain = +value
      updateSearch()
      break
    case 'clear':
      field.value = ''
      sampleInput = false
      field.focus()
      $('#search-error').hidden = true
      break
    case 'close':
      dialog.close()
      break
    case 'home':
      window.scrollTo(0, 0)
      field.select()
      break
    case 'keys':
      keyDialog()
      break
    case 'forget':
      keys = {}
      dialog.close()
      toast('Clés effacées.')
      break
    case 'guide':
      guide()
      break
    case 'mode':
      library()
      break
    case 'case':
      openCase(value)
      break
    case 'case-path': {
      const c = incident(q)
      const tx = active.items.get('1-' + c.focus)
      if (c.id === 'ronin')
        modal('Le parcours des fonds · Ronin', roninView([...active.items.values()], c), 'branches')
      else showBranches(tx, tx.moves[0])
      break
    }
    case 'demo':
      demo()
      break
    case 'live':
      start({ value: q.value, chain: q.chain, kind: q.kind, demo: false })
      break
    case 'copy':
      try {
        await navigator.clipboard.writeText(btn.dataset.text)
        toast('Copié dans le presse-papiers')
      } catch {
        modal('Copie manuelle', `<input readonly value="${esc(btn.dataset.text)}">`)
        $('dialog input').select()
      }
      break
    case 'favorite': {
      const index = favorites.findIndex((h) => same(h, q))
      if (index === -1) favorites.unshift(reference(q))
      else favorites.splice(index, 1)
      storeFavorites()
      render()
      break
    }
    case 'history':
    case 'favorites':
      saved(cmd)
      break
    case 'open':
      start((btn.dataset.type === 'favorites' ? favorites : history)[idx])
      break
    case 'remove':
      favorites.splice(idx, 1)
      storeFavorites()
      saved('favorites')
      render()
      break
    case 'clear-history':
      history = []
      saved('history')
      break
    case 'export':
      download()
      break
    case 'category':
      filters.type = value
      render()
      break
    case 'chain':
      filters.chain = filters.chain === +value ? 0 : +value
      render()
      break
    case 'filter':
      filterDialog()
      break
    case 'reset':
      filters = defaults(q)
      dialog.close()
      render()
      break
    case 'more':
      if (!active.loading) load(active, true)
      break
    case 'retry':
      path.pop()
      start(q, true)
      break
    case 'details':
      details(active.items.get(id))
      break
    case 'explore':
      start(
        { value, kind: btn.dataset.kind, chain: +btn.dataset.chain, demo: q.demo, case_id: q.case_id },
        true
      )
      break
    case 'cross': {
      const b = currentTx.actions[idx].bridge
      start(
        {
          value: b.fill ? b.sender : b.recipient,
          kind: 'wallet',
          chain: b.fill ? b.origin : b.destination,
          fingerprint: b.fingerprint,
          fill: !b.fill,
          demo: q.demo,
        },
        true
      )
      break
    }
    case 'forward':
    case 'backward':
      trace(idx, cmd === 'backward')
      break
    case 'branches':
      showBranches(currentTx, currentTx.moves[idx])
      break
    case 'sample-flow': {
      const tx = visible.find((t) => t.hash === examples.split)
      showBranches(tx, tx.moves[0])
      break
    }
    case 'step': {
      const step = path[idx]
      path = path.slice(0, +idx)
      start(step, true)
      break
    }
    case 'expand':
      modal(
        'Carte des flux',
        $('#graph').innerHTML +
          `<p>Sélectionnez une contrepartie pour filtrer le fil. La carte présente les six contreparties les plus fréquentes.</p>`,
        'expanded'
      )
      break
    case 'node':
      filters.party = nodes[idx].address
      dialog.close()
      render()
      window.scrollTo(0, 0)
      break
  }
})
openCase('ronin')
