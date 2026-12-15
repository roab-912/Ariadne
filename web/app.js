import { icon, esc, short, chainLogo, avatar, diagram, mark, programList } from './graphics.js'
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
  chronological,
  networkLabel,
  quantity,
  amount,
  timeline,
  entities,
  entityRoles,
  breakdown,
  evolution,
} from './feed.js'

const $ = (sel) => document.querySelector(sel)
const dialog = $('#dialog'),
  field = $('#query'),
  tooltip = $('#tooltip')
const { networks, examples, cases, solanaId } = await fetch('/api/config').then((r) => r.json())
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
const evmIds = networks.filter((n) => n.id !== solanaId).map((n) => n.id)
const examplesFor = (id) => (id === solanaId ? examples.solana : examples)
const canQuery = (q, keys) => keys[0] || (q.chain ? keys[q.chain] : evmIds.some((id) => keys[id]))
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
  exporting = false,
  sampleInput = false
// Leading Base58 '1' characters encode zero bytes, including the system program.
function solanaSize(s) {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  if (s.length < 32 || s.length > 88) return 0
  let n = 0n
  for (const c of s) {
    const digit = alphabet.indexOf(c)
    if (digit < 0) return 0
    n = 58n * n + BigInt(digit)
  }
  return s.match(/^1*/)[0].length + (n ? Math.ceil(n.toString(16).length / 2) : 0)
}
const isValid = (type, v, id) =>
  id === solanaId
    ? solanaSize(v) === (type === 'transaction' ? 64 : 32)
    : (type === 'transaction' ? /^0x[0-9a-f]{64}$/ : /^0x[0-9a-f]{40}$/).test(v)
const same = (a, b) =>
  a.kind === b.kind &&
  a.chain === b.chain &&
  a.value === b.value &&
  a.demo === b.demo &&
  !!a.overview === !!b.overview &&
  a.case_id === b.case_id
const keyFor = (id) => keys[id] || keys[0] || ''
try {
  favorites = JSON.parse(localStorage.getItem('ariadne.favorites') || '[]')
    .filter(
      (q) =>
        Object.hasOwn(kinds, q.kind) &&
        typeof q.value === 'string' &&
        isValid(q.kind, q.value, q.chain) &&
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
  const [title, description] = glossary[btn.dataset.tip || btn.dataset.role]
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
    const btn =
      e.target.closest('[data-tip],[data-role]') ||
      (type === 'focusin' && e.target.matches(':focus-visible') && e.target.querySelector('[data-role]'))
    if (btn) showTip(btn)
  })
for (const type of ['pointerout', 'focusout'])
  document.addEventListener(type, (e) => {
    const btn =
      e.target.closest('[data-tip],[data-role]') ||
      (type === 'focusout' && e.target.querySelector('[data-role]'))
    if (btn && !btn.contains(e.relatedTarget)) hideTip()
  })
window.addEventListener('scroll', hideTip, true)
window.addEventListener('resize', hideTip)

// Keep the modal's numbering independent from the feed underneath it.
for (const type of ['pointerover', 'focusin', 'pointerout', 'focusout']) {
  document.addEventListener(type, (e) => {
    const source = e.target.closest('[data-number]')
    if (!source || source.contains(e.relatedTarget)) return
    const scope = source.closest('dialog, main')
    const on = type === 'pointerover' || type === 'focusin'
    scope
      ?.querySelectorAll(`[data-number="${source.dataset.number}"]`)
      .forEach((el) => el.classList.toggle('linked', on))
  })
}
function closeMenus() {
  for (const name of ['kind', 'network']) {
    $('#' + name + 'Menu').hidden = true
    $('#' + name).setAttribute('aria-expanded', 'false')
  }
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    // Hovering over a map label must not swallow Escape in the dialog.
    if (!tooltip.hidden && !dialog.open) e.preventDefault()
    hideTip()
    closeMenus()
  }
})
const dialogTrail = []
function modal(title, html, style = '', nested = false) {
  hideTip()
  document.body.append(tooltip, $('#toast'))
  if (nested && dialog.open) {
    dialogTrail.push({
      children: [...dialog.children],
      style: dialog.className,
      scroll: dialog.scrollTop,
      focus: document.activeElement,
      tx: currentTx,
    })
  } else dialogTrail.length = 0
  const back = dialogTrail.length
    ? `<button class="icon-btn" data-do="dialog-back" aria-label="Back" title="Back">${icon('back', 21)}</button>`
    : ''
  dialog.className = style
  dialog.innerHTML = `<div class="modal-title">${back}<h2 id="modal-title">${title}</h2><button class="icon-btn" data-do="close" aria-label="Close">${icon('x', 22)}</button></div><div class="content">${html}</div>`
  if (!dialog.open) dialog.showModal()
  else dialog.querySelector('.modal-title button').focus({ preventScroll: true })
  dialog.scrollTop = 0
  return dialog.querySelector('.content')
}
function previousDialog() {
  const prev = dialogTrail.pop()
  if (!prev) return dialog.close()
  hideTip()
  document.body.append(tooltip, $('#toast'))
  dialog.className = prev.style
  dialog.replaceChildren(...prev.children)
  dialog.scrollTop = prev.scroll
  currentTx = prev.tx
  const focus = dialog.contains(prev.focus) ? prev.focus : dialog.querySelector('.modal-title button')
  focus.focus({ preventScroll: true })
}
dialog.addEventListener('cancel', (e) => {
  if (dialogTrail.length) {
    e.preventDefault()
    previousDialog()
  }
})
dialog.addEventListener('close', () => {
  if (dialog.open) return
  dialogTrail.length = 0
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

function updateSubmit() {
  const button = $('#submit')
  const needsKey = !sampleInput && !canQuery({ chain }, keys)
  $('#search-toggle span').textContent = needsKey ? 'Key required' : 'Live search'
  $('#search-title').textContent = sampleInput ? 'Explore simulated data' : 'Start an investigation'
  $('[data-do="live"]').hidden = !active.q.overview
  button.className = offline(active.q) ? 'outline' : 'primary'
  button.innerHTML = sampleInput
    ? 'Run exercise'
    : needsKey
      ? 'Search live · Key required'
      : 'Search live' + icon('arrow', 17)
  field.removeAttribute('aria-invalid')
  field.removeAttribute('aria-describedby')
  $('#search-error').hidden = true
}

function setupPanning(content) {
  const area = content.querySelector('.branch-scroll')
  if (!area) return
  area.insertAdjacentHTML(
    'beforebegin',
    `<div class="pan-controls" hidden>
    <button class="outline" aria-label="Scroll diagram left" data-do="pan" data-value="-1">${icon('back')}</button>
    <span>Swipe or use the arrows</span>
    <button class="outline" aria-label="Scroll diagram right" data-do="pan" data-value="1">${icon('arrow')}</button>
  </div>`
  )
  const controls = area.previousElementSibling
  function updatePan() {
    const end = area.scrollWidth - area.clientWidth
    controls.hidden = end < 2
    controls.firstElementChild.disabled = area.scrollLeft < 1
    controls.lastElementChild.disabled = area.scrollLeft >= end - 1
  }
  const observer = new ResizeObserver(updatePan)
  observer.observe(area)
  area.addEventListener('scroll', updatePan)
  dialog.addEventListener('close', () => observer.disconnect(), { once: true })
}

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
    (net ? chainLogo(net.id, 21) + (net.id === 56 ? 'BNB Chain' : net.name) : stack + 'All networks') +
    icon('down', 16)
  $('#networkMenu').innerHTML =
    choice('picknet', 0, icon('layers') + 'All networks', !chain) +
    networks
      .map((n) =>
        choice('picknet', n.id, chainLogo(n.id) + n.name + (n.id === 56 ? ' · Binance' : ''), n.id === chain)
      )
      .join('')
  field.placeholder = (
    chain === solanaId
      ? {
          wallet: 'Solana address (Base58)',
          token: 'SPL mint address (Base58)',
          transaction: 'Solana signature (Base58)',
        }
      : !chain
        ? {
            wallet: 'Wallet address (0x… or Solana)',
            token: 'Token contract or SPL mint',
            transaction: 'EVM hash or Solana signature',
          }
        : {
            wallet: 'Wallet address (0x…)',
            token: chain === 56 ? 'BEP-20 contract (0x…)' : 'ERC-20 contract address (0x…)',
            transaction: 'Transaction hash (0x…)',
          }
  )[kind]
  field.setAttribute('aria-label', field.placeholder)
  updateSubmit()
}

// Browser entries contain only a tab-local index. Keep results and filters in memory.
const visits = []
let visitIndex = -1
const session = performance.timeOrigin
window.history.scrollRestoration = 'manual'
window.addEventListener('popstate', ({ state }) => {
  const item = state?.session === session && visits[state.index]
  if (!item) return
  visitIndex = state.index
  path = visits.slice(visitIndex - item.depth, visitIndex)
  start(item.q, true, item)
})

function start(q, drill = false, previous = null) {
  if (!previous && !offline(q) && !canQuery(q, keys)) {
    return keyDialog(q, drill)
  }
  dialog.close()
  if (active) {
    active.filters = filters
    active.scroll = window.scrollY
  }
  active?.abort.abort()
  const item = previous || {
    q,
    items: new Map(),
    roles: new Map(),
    pages: new Map(),
    warnings: new Set(),
    errors: new Map(),
  }
  item.abort = new AbortController()
  if (!drill) path = []
  if (!previous) {
    item.depth = path.length
    visitIndex++
    visits.splice(visitIndex, visits.length - visitIndex, item)
    const method = visitIndex === 0 ? 'replaceState' : 'pushState'
    window.history[method]({ session, index: visitIndex }, '')
  }
  path.push(item)
  active = item
  filters = item.filters || defaults(q)
  kind = q.kind
  chain = q.chain
  field.value = q.overview ? '' : q.value
  $('#search-toggle').hidden = !q.overview
  $('#search-toggle').setAttribute('aria-expanded', 'false')
  sampleInput = q.demo
  updateSearch()
  const entry = reference(q)
  history = [entry, ...history.filter((h) => !same(h, entry))].slice(0, 30)
  if (previous && !item.loading) render()
  else load(item, !!item.more)
  window.scrollTo(0, item.scroll || 0)
}

async function load(state, more) {
  const { q, abort, items, warnings, pages, errors } = state
  state.loading = true
  state.more = more
  render()
  const ids = more ? [...pages.keys()] : q.chain ? [q.chain] : [...evmIds]
  // Bound concurrency for multi-network searches.
  async function worker() {
    while (ids.length && !abort.signal.aborted) {
      const id = ids.shift()
      const key = offline(q) ? '' : keyFor(id)
      if (!offline(q) && !key) {
        errors.set(id, 'Missing API key.')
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
        state.roles.set(id, { ...state.roles.get(id), ...data.entities })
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
        if (!abort.signal.aborted) errors.set(id, 'Cannot reach the local server.')
      }
    }
  }
  await Promise.all([worker(), worker()])
  if (abort.signal.aborted) return
  state.loading = false
  if (state === active) render()
}

function demo(k = 'wallet', net = 0) {
  start({ kind: k, value: examplesFor(net)[k], chain: net, demo: true })
}
function openCase(id) {
  const c = cases.find((c) => c.id === id)
  start({ kind: 'wallet', value: c.wallet, chain: 1, demo: false, case_id: id, overview: true })
}
const exercises = `<p>Follow a simulated 100 USDC transfer. Two payments of 50 USDC reach the same account. No key needed.</p>
  <div class="exercise-choices">
    <button class="outline" data-do="demo">${chainLogo(56)}BNB Smart Chain ${icon('right', 16)}</button>
    <button class="outline" data-do="demo" data-value="${solanaId}">${chainLogo(solanaId)}Solana ${icon('right', 16)}</button>
  </div>`

function library() {
  const [c] = cases
  modal(
    'Choose a starting point',
    `<h3>Explore a case</h3>
    <p>${c.date} · Ethereum. Follow the Ronin Bridge withdrawals and subsequent trades across 20 archived transactions from Blockscout.</p>
    <button class="outline" data-do="case" data-value="${c.id}">${mark(c.name)}Open the Ronin case ${icon('right', 17)}</button>
    <h3>Try the 100 USDC exercise</h3>${exercises}
    <h3>Start an investigation</h3>
    <p>Look up a public wallet, transaction or token using an Alchemy API key.</p>
    <div class="actions"><button class="link" data-do="new-search">Search live</button><button class="outline" data-do="keys">API keys</button></div>`
  )
}
$('#search').addEventListener('submit', (e) => {
  e.preventDefault()
  const raw = field.value.trim()
  if (!chain && [32, 64].includes(solanaSize(raw))) chain = solanaId
  const value = chain === solanaId ? raw : raw.toLowerCase()
  if (!isValid(kind, value, chain)) {
    const err = $('#search-error')
    err.textContent =
      chain === solanaId
        ? `${field.placeholder} · ${kind === 'transaction' ? 64 : 32} bytes required, case-sensitive.`
        : `${field.placeholder} · Enter 0x followed by ${kind === 'transaction' ? 64 : 40} hexadecimal characters.`
    err.hidden = false
    field.setAttribute('aria-invalid', 'true')
    field.setAttribute('aria-describedby', 'search-error')
    field.focus()
    return
  }
  start({ kind, value, chain, demo: sampleInput })
})
field.addEventListener('input', () => {
  sampleInput = false
  updateSubmit()
  const raw = field.value.trim()
  const bytes = solanaSize(raw)
  const sol = bytes === 32 || bytes === 64
  const evm = /^0x(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(raw)
  if (!sol && !evm) return
  if (sol) chain = solanaId
  else if (chain === solanaId) chain = 0
  if (bytes === 64 || (evm && raw.length === 66)) kind = 'transaction'
  else if (kind === 'transaction') kind = 'wallet'
  updateSearch()
})

const assetId = (tx, m) => tx.chain + '-' + (m.token || 'native')
function render() {
  const { q, items, pages, loading, warnings, errors } = active
  const fav = favorites.some((h) => same(h, q))
  const f = filters
  const c = incident(q)
  const extra = !!(f.chain || f.period || f.asset || f.party || f.order !== defaults(q).order)
  $('#mode').classList.toggle('live', !offline(q))
  $('#mode').innerHTML = (c ? 'Historical case' : q.demo ? 'Exercise' : 'Alchemy') + icon('down', 14)
  $('#mode').title = 'Choose a case, exercise or live search'
  const exercise = examplesFor(q.chain)
  active.sampleFlow =
    q.demo && !q.trace && q.kind === 'wallet' && q.value === exercise.wallet
      ? [...items.values()].find((tx) => tx.hash === exercise.split)
      : null
  const { sampleFlow } = active
  const banner = $('#case-bar')
  banner.hidden = !c && !sampleFlow
  if (c) {
    banner.innerHTML = `<div class="case-title">${mark(c.name, 34)}<div><span>Explore a case</span><h2 id="case-name">${c.name}</h2></div></div>
      <div class="case-description">Follow 25.5 million USDC through two accounts and see where the ETH went.
        <div>20 archived transactions · Analysis by <a class="link" href="${c.source}" target="_blank" rel="noreferrer">${c.publisher} ${icon('external', 12)}</a></div>
      </div>
      <div class="case-actions">
        ${q.overview ? `<button class="primary" data-do="case-path" ${loading || !items.has('1-' + c.focus) ? 'disabled' : ''}>${icon('graph', 17)}View case flow</button>` : `<button class="primary" data-do="case" data-value="${c.id}">Reopen case</button>`}
        <span>${icon('check', 15)}No key needed</span>
      </div>
      <button class="outline" data-do="exercises">Try the 100 USDC exercise ${icon('right', 15)}</button>`
  } else if (sampleFlow) {
    banner.innerHTML = `<div class="case-title">${chainLogo(sampleFlow.chain, 34)}<div><span>Practice with simulated data</span><h2 id="case-name">${nets.get(sampleFlow.chain).name}</h2></div></div>
      <div class="case-description">See how two payments of 50 USDC reach the same account.</div>
      <button data-do="sample-flow" class="primary">${icon('graph', 17)} Trace 100 USDC</button>
      <button class="outline" data-do="exercises">Switch exercise ${icon('down', 15)}</button>`
  } else banner.replaceChildren()
  $('#subject').innerHTML =
    `${q.kind === 'wallet' ? avatar(q.value, 24) : icon(q.kind, 21)}<span class="mono" title="${q.value}">${short(q.value)}</span>${copy(q.value)}`
  $('.favorite').setAttribute('aria-label', fav ? 'Remove from favorites' : 'Add to favorites')
  $('.favorite').setAttribute('aria-pressed', String(fav))
  $('.heading-tools [data-do="filter"]').classList.toggle('on', extra)
  const base = [...items.values()].filter(
    (tx) =>
      (!q.fingerprint ||
        tx.actions.some((a) => a.bridge?.fingerprint === q.fingerprint && a.bridge.fill === q.fill)) &&
      (!f.period || timestamp(tx) > Date.now() - f.period * 86400000) &&
      (!f.asset || tx.moves.some((m) => assetId(tx, m) === f.asset)) &&
      (!f.party ||
        tx.moves.some((m) => [m.from, m.to].includes(f.party)) ||
        tx.target === f.party ||
        tx.actions.some((a) => a.address === f.party))
  )
  const matches = base.filter((tx) => !f.chain || f.chain === tx.chain)
  visible = matches
    .filter((tx) => f.type === 'all' || category(tx, q) === f.type)
    .sort((a, b) => (f.order === 'asc' ? 1 : -1) * chronological(a, b))
  updateExport()
  const filterBar = $('#filters')
  if (!filterBar.children.length) {
    filterBar.innerHTML = Object.entries(categories)
      .map(([k, name]) => `<button data-do="category" data-value="${k}">${name}</button>`)
      .join('')
  }
  for (const button of filterBar.children)
    button.setAttribute('aria-pressed', String(f.type === button.dataset.value))
  const status = `Showing ${visible.length} of ${items.size} ${items.size === 1 ? 'transaction' : 'transactions'}`
  if ($('#result-count').textContent !== status) $('#result-count').textContent = status
  const notes = []
  if (f.party) notes.push(`Counterparty · ${short(f.party)}`)
  if (f.chain) notes.push(nets.get(f.chain).name)
  if (f.asset) notes.push('Selected asset')
  if (f.period) notes.push(f.period === 1 ? 'Last 24 hours' : `Last ${f.period} days`)
  if (f.order !== defaults(q).order) notes.push(f.order === 'asc' ? 'Oldest first' : 'Newest first')
  const problems = [...errors]
    .map(([id, e]) => nets.get(id).name + ' · ' + esc(e))
    .concat([...warnings].map(esc))
  $('#notice').innerHTML =
    (extra
      ? `<div class="note">${notes.join(' · ')} <button class="link" data-do="reset">Reset filters</button></div>`
      : '') +
    (loading ? '<div class="note busy">Loading transactions…</div>' : '') +
    (problems.length
      ? `<div class="note warn">${problems.join('<br>')} <button class="link" data-do="keys">API keys</button> <button class="link" data-do="retry">Retry</button></div>`
      : '')
  $('#path').hidden = path.length < 2
  $('#path').innerHTML =
    `<div class="crumbs"><button data-do="step" data-idx="${path.length - 2}">${icon('back', 16)}Back</button>
    ${path.map(({ q: step }, k) => `<button data-do="step" data-idx="${k}" ${k === path.length - 1 ? 'disabled aria-current="page"' : ''}>${icon(step.kind, 16)}${step.overview ? incident(step).name : short(step.value)} ${step.chain ? chainLogo(step.chain, 16) : ''}</button>`).join(icon('right', 14))}</div>` +
    (q.trace
      ? `<p>${q.trace.backward ? 'Earlier incoming transfers' : 'Later outgoing transfers'} of the same asset relative to ${short(q.trace.hash)}. These possible paths do not establish the source of the funds. ${info('trace')}</p>`
      : '') +
    (q.fingerprint
      ? '<p>Checking loaded receipts for this wallet for a matching Across transaction.</p>'
      : '')
  let empty = q.fingerprint
    ? 'No matching event in the loaded receipts.'
    : q.trace
      ? 'No matching path in the loaded data.'
      : q.kind === 'transaction'
        ? 'Transaction not found.'
        : 'No transfers found.'
  if (extra || f.type !== 'all') empty = 'No transactions match these filters.'
  if (
    c &&
    f.period &&
    items.size &&
    ![...items.values()].some((tx) => timestamp(tx) > Date.now() - f.period * 86400000)
  )
    empty =
      'The Ronin case covers March 2022. Choose “Entire loaded feed” to see these archived transactions.'
  if (errors.size && !items.size) empty = 'Data unavailable for this search.'
  nodes = entities(visible, q)
  const roleFor = entityRoles(items.values(), q, active.roles)
  for (const node of nodes) node.role = roleFor(node.address, node.chain)
  const centerRole = q.kind === 'wallet' ? roleFor(q.value, f.chain || q.chain) : q.kind
  $('#feed').innerHTML =
    timeline(visible, q, nets, nodes) +
    (!visible.length && !loading
      ? `<div class="empty">${empty}
      ${!extra && f.type !== 'all' ? '<button class="link" data-do="reset">Reset filters</button>' : ''}
      ${q.demo && path.length === 1 && !items.size ? '<button class="link" data-do="keys">Explore live data</button>' : ''}</div>`
      : '') +
    (pages.size
      ? `<button class="outline more" data-do="more" ${loading ? 'disabled' : ''}>Load more ${icon('down', 16)}</button>`
      : '') +
    (visible.length
      ? `<footer>${visible.length} transaction${visible.length > 1 ? 's' : ''} · ${c ? 'Historical data from Blockscout' : q.demo ? 'Simulated data' : 'Data from Alchemy'} · Local time</footer>`
      : '')
  $('#graph').innerHTML =
    diagram(nodes, q.value, centerRole) +
    (q.chain === solanaId ? programList(visible, q.value, solanaId) : '')
  $('#breakdown').hidden = !visible.length || !!c
  $('#evolution').hidden = !visible.length || !!c
  if (!c && visible.length) {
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
    return `<input type="password" name="key${id}" id="key${id}" autocomplete="off" minlength="8" maxlength="128" pattern="[a-zA-Z0-9_\\-]+" placeholder="${keys[id] ? 'Key saved for this tab' : id ? 'Use shared key' : 'Your Alchemy app key'}">`
  }
  modal(
    'API keys',
    `<p>${next ? 'This search requires an Alchemy key. ' : ''}Use one key for all six networks or enter a key for each network. Enable the networks in your Alchemy app.</p>
    <form id="keyForm" autocomplete="off">
      <label>Alchemy key ${input(0)}</label>
      <details><summary>Keys by network</summary>${networks.map((n) => `<label>${n.name}${input(n.id)}</label>`).join('')}</details>
      <p>Keys stay in memory in this tab. The local server forwards them only to Alchemy. Never enter a wallet’s private key.</p>
      <p id="key-error" role="alert"></p>
      <div class="actions">${Object.keys(keys).length ? '<button type="button" class="link" data-do="forget">Clear keys</button>' : '<a class="link" target="_blank" rel="noreferrer" href="https://dashboard.alchemy.com/">Open Alchemy ↗</a>'}
      <button class="primary">${next ? 'Search live' : 'Save'}</button></div>
    </form>`
  )
  $('#keyForm').onsubmit = (e) => {
    e.preventDefault()
    const proposed = { ...keys }
    for (const id of [0, ...nets.keys()]) {
      const key = $('#key' + id).value.trim()
      if (key) proposed[id] = key
    }
    if (!Object.keys(proposed).length || (next && !canQuery(next, proposed))) {
      $('#key-error').textContent = 'Add a key for the requested network.'
      return
    }
    keys = proposed
    if (next) start(next, drill)
    else {
      dialog.close()
      if (sampleInput) {
        field.value = ''
        sampleInput = false
        field.focus()
      }
      updateSubmit()
      $('#search-toggle').setAttribute('aria-expanded', 'true')
      toast('Keys saved for this tab.')
    }
  }
}

function filterDialog() {
  const sol = active.q.chain === solanaId
  const assets = new Map([['', 'All assets']])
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
    'Feed filters',
    `<form id="f-form">
    ${select('chain', 'Network', [[0, 'All networks in the feed'], ...networks.filter((n) => (!active.q.chain ? n.id !== solanaId : n.id === active.q.chain)).map((n) => [n.id, n.name])])}
    ${select('asset', 'Asset', [...assets])}
    ${select('period', 'Time range', [
      [0, 'Entire loaded feed'],
      [1, '24 hours'],
      [7, '7 days'],
      [30, '30 days'],
    ])}
    ${select('order', 'Sort order', [
      ['desc', 'Newest first'],
      ['asc', 'Oldest first'],
    ])}
    <label>Counterparty<input name="party" value="${filters.party}" placeholder="${sol ? 'Solana address' : '0x… address'}" pattern="${sol ? '[1-9A-HJ-NP-Za-km-z]{32,44}' : '0x[a-fA-F0-9]{40}'}"></label>
    <div class="actions"><button type="button" class="link" data-do="reset">Reset</button><button class="primary">Apply</button></div>
  </form>`
  )
  $('#f-form').onsubmit = (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    if (sol && f.party && !isValid('wallet', f.party, solanaId)) return toast('Invalid Solana address.')
    filters = {
      ...filters,
      ...f,
      party: sol ? f.party : f.party.toLowerCase(),
      chain: +f.chain,
      period: +f.period,
    }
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
  const label = b.fill ? 'deposit' : 'payout'
  return `<div class="bridge-details">
    <strong>${nets.get(b.origin)?.name || b.origin} → ${nets.get(b.destination)?.name || b.destination}</strong>
    <p>Across ID ${b.deposit} · ${b.fill ? 'Payout' : 'Deposit'} observed.</p>
    ${
      match
        ? `<button class="outline" data-do="details" data-id="${txId(match)}">View matching ${label} ${icon('arrow')}</button>`
        : nets.has(id)
          ? `<p>The other step is missing from this feed.</p><button class="outline" data-do="cross" data-idx="${i}">Find ${label} on ${nets.get(id).name}</button>`
          : 'Unsupported network.'
    }
  </div>`
}

function details(tx, nested = false) {
  const net = nets.get(tx.chain)
  const sol = tx.chain === solanaId
  const demo = active.q.demo
  const state = { success: 'Confirmed', failed: 'Failed', unverified: 'Unverified receipt' }[tx.status]
  const operation = (a) =>
    ({
      swap: 'Swap',
      add: 'Liquidity added (LP)',
      remove: 'Liquidity removed (LP)',
      contract: sol ? 'Solana program' : 'Smart contract',
      bridge: 'Bridge',
    })[a.kind]
  const txSearch = `<button class="outline" data-do="explore" data-kind="transaction" data-value="${tx.hash}" data-chain="${tx.chain}">${active.q.case_id ? 'Isolate transaction' : 'All transfers'} ${icon('arrow')}</button>`
  modal(
    'Transaction details',
    `
    <div class="detail-head">${networkLabel(net)}${demo ? 'Demo · ' : ''}${state}</div>
    <div class="full-hash mono">${tx.hash}${copy(tx.hash)}</div>
    <p>${day(date(tx))} at ${clock(date(tx))} · ${sol ? 'Slot' : 'Block'} ${tx.block.toLocaleString('en-US')} ${tx.index == null ? '' : '· Position ' + tx.index}</p>
    <dl><dt>${sol ? 'Fee payer' : 'Initiator'}</dt><dd>${addressLink(tx.caller, tx)}</dd>
      <dt>${sol && tx.actions.length ? 'Program' : 'Destination'}</dt><dd>${addressLink(tx.target, tx)}</dd>
      ${tx.fee ? `<dt>Execution fee ${info('gas')}</dt><dd>${amount(tx.fee, sol ? 9 : 18)} ${net.native}</dd>` : ''}</dl>
    ${tx.actions
      .map(
        (
          a,
          i
        ) => `<div class="signal"><strong>${operation(a)} ${info(sol ? 'program' : ['add', 'remove'].includes(a.kind) ? 'lp' : a.kind)}</strong>
      <div>${esc(a.evidence)} · ${addressLink(a.address, tx)}</div>${describeBridge(a, i)}</div>`
      )
      .join('')}
    <h3>${active.q.kind === 'transaction' ? 'Decoded transfers' : 'Transfers in this feed'}</h3>
    ${tx.moves.length ? '<p class="trace-help">Trace the same asset for up to two steps. Earlier receipts show what the sender received before this payment. Later transfers show what the recipient sent next.</p>' : ''}
    ${
      tx.moves
        .map(
          (m, i) => `<div class="move">
      ${quantity(m, true)}
      ${m.token ? `<div>${sol ? 'SPL mint' : 'Token contract'} ${info('token')} ${addressLink(m.token, tx, 'token')}</div>` : ''}
      <div class="parties">${addressLink(m.from, tx)} ${icon('arrow', 15)} ${addressLink(m.to, tx)}</div>
      ${m.ceiling ? `<div>Limit ${info('trace')} ${amount(m.ceiling, m.decimals)} ${esc(m.symbol)}</div>` : ''}
      <div class="trace-actions">
        <button class="outline" data-do="branches" data-idx="${i}" ${/^0x0+$/.test(m.to) ? 'disabled' : ''}>${icon('graph', 15)}Trace ${esc(m.symbol)} · 2 steps</button>
        <button class="outline" data-do="backward" data-idx="${i}" ${/^0x0+$/.test(m.from) ? 'disabled' : ''}>Earlier receipts</button>
        <button class="outline" data-do="forward" data-idx="${i}" ${/^0x0+$/.test(m.to) ? 'disabled' : ''}>Later transfers ${icon('arrow', 15)}</button>
      </div>
    </div>`
        )
        .join('') || '<p>No transfers decoded.</p>'
    }
    <p>${sol ? 'Decoded SOL and SPL transfers. Owners replace token accounts when known.' : active.q.case_id ? 'This archive only covers transfers documented in the case. Traces are limited to these transfers.' : active.q.kind === 'transaction' ? 'Native value, available internal transfers and ERC-20 logs.' : 'Only transfers matching the search appear here.'}</p>
    <div class="actions">${active.q.kind === 'transaction' ? '' : txSearch}
      ${demo ? '' : `<a class="link" href="${net.explorer}/tx/${tx.hash}" target="_blank" rel="noreferrer">Explorer ${icon('external', 15)}</a>`}</div>`,
    'drawer',
    nested
  )
  currentTx = tx
}

function explore(value, kind, chain) {
  const { demo, case_id } = active.q
  const next = { value, kind, chain, demo, case_id }
  if (same(active.q, next) && !active.q.trace && !active.q.fingerprint) {
    dialog.close()
    filters = defaults(next)
    render()
    window.scrollTo(0, 0)
    return
  }
  start(next, true)
}

function openFlowTransaction(tx) {
  // A second hop can lie outside the current feed. In that case, query its hash.
  const loaded = active.items.get(txId(tx))
  if (loaded && tx.moves.every((m) => loaded.moves.some((item) => item.id === m.id))) details(loaded, true)
  else explore(tx.hash, 'transaction', tx.chain)
}

function openFlow(link) {
  const txs = [...link.txs.values()]
  if (txs.length === 1) return openFlowTransaction(txs[0])
  const source = link.from || link.source || active.q.value
  const name = esc(link.protocol || short(link.address || link.to))
  const arrow = { in: '←', out: '→', both: '↔' }[link.flow]
  const rows = txs
    .map((tx, k) => {
      const related = tx.moves.filter((m) => !link.address || [m.from, m.to].includes(link.address))
      const moves = link.source || !related.length ? tx.moves : related
      const amounts = moves
        .slice(0, 2)
        .map((m) => quantity(m))
        .join(icon(link.source ? 'arrow' : 'plus', 15))
      const sent = moves.some((m) => m.from === source || m.to === link.address)
      const received = moves.some((m) => m.to === source || m.from === link.address)
      const direction = sent && received ? 'swap' : sent ? 'out' : 'in'
      const label = {
        swap: tx.actions?.some((a) => a.kind === 'swap') ? 'Swap' : 'In and out',
        out: 'Outgoing',
        in: 'Incoming',
      }[direction]
      const badge =
        link.flow === 'both'
          ? `<span class="flow-direction ${direction}">${icon(direction, 15)}${label}</span>`
          : ''
      return `<button class="flow-row" data-do="flow-tx" data-idx="${k}">
      <span><span class="amounts">${badge}${amounts || 'Contract call'}${moves.length > 2 ? ' +' + (moves.length - 2) : ''}</span>
      <small>${chainLogo(tx.chain, 14)}${day(date(tx))} · ${clock(date(tx))} · ${short(tx.hash)}</small></span>${icon('right', 18)}</button>`
    })
    .join('')
  const content = modal(
    `${link.scope || 'Map'} link ${link.number} · ${txs.length} transactions`,
    `<div class="flow-pair ${link.flow}">${short(source)} <span>${arrow}</span> ${name}</div>${rows}`,
    'flow-list',
    true
  )
  content.transactions = txs
}

function openCenter(q) {
  if (q.kind === 'transaction') return details(visible[0], true)
  if (q.overview || q.trace || q.fingerprint) return explore(q.value, q.kind, q.chain)
  const net = nets.get(q.chain)
  modal(
    `${kinds[q.kind]} · ${short(q.value)}`,
    `<div class="full-hash mono">${q.value}${copy(q.value)}</div>
    <p>${net ? networkLabel(net) : 'All networks'} · ${visible.length} transaction${visible.length > 1 ? 's' : ''} in this feed</p>
    <div class="actions"><button class="outline" data-do="reset">Show full feed</button>
    ${!net || q.demo ? '' : `<a class="link" href="${net.explorer}/${q.chain === solanaId ? (q.kind === 'token' ? 'token' : 'account') : 'address'}/${q.value}" target="_blank" rel="noreferrer">Explorer ${icon('external', 15)}</a>`}</div>`,
    '',
    true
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
    `${esc(m.symbol)} only · 2 steps`,
    '<div class="empty" role="status">Looking for outgoing transfers and common recipients…</div>',
    'branches',
    true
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
    if (!content.isConnected) return
    if (res.ok && args.case_id) data.warnings.push('This archive covers only the transfers in this case.')
    if (res.ok) {
      const observed = new Map(active.roles)
      observed.set(chain, { ...observed.get(chain), ...data.entities })
      const roleFor = entityRoles(active.items.values(), active.q, observed)
      const { html, links } = branchView(data, tx, m, nets.get(chain), demo, roleFor)
      content.innerHTML = html
      content.links = links
      setupPanning(content)
    } else content.innerHTML = `<p>${esc(data.message)}</p>`
  } catch {
    content.textContent = 'Could not calculate the flow.'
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
    fav ? 'Favorites' : 'History',
    `<p>${fav ? 'Addresses and transactions saved in this browser.' : 'Searches from this tab, newest first.'}</p>
    ${
      list
        .map(
          (q, i) => `<div class="saved">
      <button data-do="open" data-type="${type}" data-idx="${i}">${icon(q.kind, 22)}
      <span>${kinds[q.kind]} · ${short(q.value)}<small>${nets.get(q.chain)?.name || 'All networks'}${q.demo ? ' · Exercise' : incident(q) ? ' · ' + incident(q).name : ''}</small></span>${icon('right')}</button>
      ${fav ? `<button class="icon-btn" data-do="remove" data-idx="${i}" aria-label="Remove this favorite">${icon('x')}</button>` : ''}
    </div>`
        )
        .join('') || '<div class="empty">No saved searches</div>'
    }
    ${fav || !list.length ? '' : '<button class="link" data-do="clear-history">Clear history</button>'}`
  )
}
function storeFavorites() {
  try {
    localStorage.setItem('ariadne.favorites', JSON.stringify(favorites))
  } catch {
    toast('Local storage unavailable. Favorites are temporary.')
  }
}
function guide() {
  modal(
    'User guide',
    `<h3>Explore a case</h3>
    <p>Choose “View case flow” to follow the Ronin withdrawals through trades into ETH. The case is archived and requires no key. For a transfer in the same asset, use “Trace USDC · 2 steps” in its details.</p>
    <h3>Try the 100 USDC exercise</h3>${exercises}
    <p>Choose a network, then select “Trace 100 USDC” above the feed.</p>
    <h3>Start an investigation</h3>
    <p>Enter your Alchemy key under “API keys”. With “All networks” selected, Ariadne looks up a 0x address on five EVM networks, including BNB Smart Chain (Binance). A Base58 address or signature selects Solana. For a token, choose “Token” and enter the contract or SPL mint.</p>
    <h3>Read the feed</h3>
    <p>Each card groups the transfers in one transaction. Open a card to see the events detected. Several protocols can emit the same swap event. Verify the contract before identifying an asset.</p>
    <h3>Follow funds</h3>
    <p>Select “Later transfers” for the recipient’s next payments, or “Earlier receipts” for the sender’s previous income. “Trace” maps up to two steps on the same network, in the same asset. It assigns funds to the earliest outgoing transfers, checking the first page of up to seven address histories. Timing alone cannot establish where the funds came from.</p>
    <h3>Explore the flow map</h3>
    <p>Hover over a badge to see what the role means. An event can identify a contract as a bridge or a liquidity pool. The archive checks code at the first observed block. Live searches check the current code. “Wallet” indicates a likely role and does not identify the owner.</p>
    <p>Click an address to open its feed. The Back button in Ariadne or your browser restores the previous feed and filters. Press Tab from the top of the page, then Enter to open the map. On mobile, use “Map” next to the feed title.</p>
    <p>The map shows up to six of the most frequent counterparties. Each arrow gets a number based on the first visible transaction for that link. Click the arrow or its number in the feed to see the transactions.</p>
    <p>For a token or transaction, arrows point from senders to the center and from the center to recipients. Filters and loaded pages determine which links appear.</p>
    <h3>Download an investigation report</h3>
    <p>The PDF button shows the current transaction count. The report lists visible transactions from oldest to newest. Change filters or load more pages to adjust the scope. Each step represents one transaction. A number on the map can group several transactions.</p>
    <p>This tab generates the report. It includes public references and data limitations. Check the contents before sharing.</p>
    <h3>Coverage limits</h3>
    <p>EVM histories include native, ERC-20 and BEP-20 transfers, plus internal transfers on Ethereum, Base, Polygon and BNB Smart Chain. Across matching is limited to the supported EVM networks.</p>
    <p>Solana includes explicit SOL and SPL transfers, including inner instructions. A wallet search includes up to six current token accounts. A mint search only finds transactions that mention the mint. Transfers in the same slot with no known order are excluded from traces.</p>
    ${Object.values(glossary)
      .map(([title, desc]) => `<h3>${title}</h3><p>${desc}</p>`)
      .join('')}`
  )
}

function updateExport() {
  const button = $('.export')
  const unit = visible.length === 1 ? 'transaction' : 'transactions'
  $('#pdf-count').textContent = visible.length
  $('#pdf-unit').textContent = unit
  button.setAttribute('aria-label', `Download PDF · ${visible.length} ${unit}`)
  button.disabled = exporting || active.loading || !visible.length
  button.setAttribute('aria-busy', String(exporting))
  button.title = exporting
    ? 'Creating report…'
    : active.loading
      ? 'Loading feed…'
      : !visible.length
        ? 'No transactions to export'
        : 'Download the summary, timeline and sources for the visible feed'
}

async function download() {
  if (exporting || active.loading || !visible.length) return
  exporting = true
  updateExport()
  try {
    // Take the public selection before loading any PDF assets. Never pass API keys or cursors.
    const { q, items, errors, pages, warnings } = active
    const selection = {
      q,
      nets,
      solanaId,
      incident: incident(q),
      filters: { ...filters },
      items: [...visible].sort(chronological),
      loaded: items.size,
      role: entityRoles(visible, q, active.roles),
      trail: path.map(({ q }) => reference(q)),
      more: [...pages.keys()],
      notices: [...warnings, ...Array.from(errors, ([id, error]) => nets.get(id).name + ' · ' + error)],
    }
    const { downloadReport } = await import('./report.js')
    await downloadReport(selection)
    toast('PDF report downloaded.')
  } catch {
    toast('Could not create the PDF. Check the local server and try again.')
  } finally {
    exporting = false
    updateExport()
  }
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
      if (sampleInput) field.value = examplesFor(chain)[value]
      kind = value
      updateSearch()
      field.select()
      break
    case 'picknet':
      chain = +value
      if (sampleInput) field.value = examplesFor(chain)[kind]
      updateSearch()
      break
    case 'clear':
      field.value = ''
      sampleInput = false
      field.focus()
      updateSubmit()
      break
    case 'close':
      dialog.close()
      break
    case 'dialog-back':
      previousDialog()
      break
    case 'toggle-search':
      btn.setAttribute('aria-expanded', String(btn.getAttribute('aria-expanded') !== 'true'))
      break
    case 'home':
      $('#search-toggle').setAttribute('aria-expanded', 'true')
      window.scrollTo(0, 0)
      field.select()
      break
    case 'keys':
      keyDialog()
      break
    case 'forget':
      keys = {}
      dialog.close()
      updateSubmit()
      toast('Keys cleared.')
      break
    case 'guide':
      guide()
      break
    case 'mode':
      library()
      break
    case 'exercises':
      modal('Try the 100 USDC exercise', exercises)
      break
    case 'case':
      openCase(value)
      break
    case 'case-path': {
      const c = incident(q)
      const { html, links } = roninView(
        [...active.items.values()],
        c,
        entityRoles(active.items.values(), q, active.roles)
      )
      const content = modal('Case overview · Ronin', html, 'branches')
      content.links = links
      setupPanning(content)
      break
    }
    case 'demo':
      demo('wallet', +value || 0)
      break
    case 'live':
    case 'new-search':
      $('#search-toggle').setAttribute('aria-expanded', 'true')
      dialog.close()
      sampleInput = false
      kind = 'wallet'
      chain = cmd === 'live' ? q.chain : 0
      field.value = cmd === 'live' ? q.value : ''
      updateSearch()
      field.focus()
      field.select()
      break
    case 'copy':
      try {
        await navigator.clipboard.writeText(btn.dataset.text)
        toast('Copied to clipboard')
      } catch {
        modal('Copy manually', `<input readonly value="${esc(btn.dataset.text)}">`)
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
      if (!active.loading) load(active, false)
      break
    case 'details':
      details(active.items.get(id))
      break
    case 'explore':
    case 'node':
      explore(value, btn.dataset.kind || 'wallet', +btn.dataset.chain)
      break
    case 'center':
      openCenter(q)
      break
    case 'flow': {
      const links = btn.closest('.content')?.links || nodes
      const link = links.find((l) => l.number === +btn.dataset.number)
      if (link) openFlow(link)
      break
    }
    case 'flow-tx':
      openFlowTransaction(btn.closest('.content').transactions[idx])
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
      const tx = active.sampleFlow
      if (tx) showBranches(tx, tx.moves[0])
      break
    }
    case 'step':
      window.history.go(+idx - (path.length - 1))
      break
    case 'pan': {
      const area = btn.closest('.content').querySelector('.branch-scroll')
      area.scrollBy({ left: +value * area.clientWidth * 0.75 })
      break
    }
    case 'skip-map':
    case 'expand':
      modal(
        'Flow map',
        $('#graph').innerHTML +
          `<p>Numbers follow the first visible transaction on each link. The map shows up to six counterparties.</p>`,
        'expanded'
      ).links = nodes
      break
  }
})
openCase(cases[0].id)
