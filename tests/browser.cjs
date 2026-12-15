const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const { spawn, spawnSync } = require('node:child_process')
const { readFile } = require('node:fs/promises')
const { once } = require('node:events')
const { resolve } = require('node:path')
const url = 'http://127.0.0.1:8787'

async function report(page) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /^Download PDF · / }).click(),
  ])
  assert.match(file.suggestedFilename(), /^ariadne-report-.*\.pdf$/)
  const path = await file.path()
  const bytes = await readFile(path, 'latin1')
  assert.match(bytes, /^%PDF-/)
  assert.match(bytes, /%%EOF\s*$/)
  const pages = bytes.match(/\/Type \/Page\b/g).length
  assert(pages >= 2)
  assert.match(bytes, /\/StructTreeRoot \d+ 0 R/)
  assert.match(bytes, /\/MarkInfo << \/Marked true >>/)
  assert.match(bytes, /\/StructElem \/S \/H1\b/)
  assert.equal(bytes.match(/\/StructParents \d+ \/Tabs \/S/g).length, pages)
  const annotations = bytes.match(/\/Subtype \/Link/g) || []
  assert.equal((bytes.match(/\/Type \/OBJR/g) || []).length, annotations.length)
  const links = Array.from(bytes.matchAll(/https:\/\/[^/]+\/tx\/([a-zA-Z0-9]+)/g), (match) => match[1])
  // Poppler is optional. When available, verify the text seen by a PDF reader.
  const content = spawnSync('pdftotext', ['-enc', 'UTF-8', path, '-'], {
    encoding: 'utf8',
    windowsHide: true,
  })
  if (content.error?.code !== 'ENOENT') assert.equal(content.status, 0, content.stderr)
  return { bytes, links, text: content.stdout?.replace(/\s+/g, ' ') }
}

async function verify(page) {
  const errors = []
  page.setDefaultTimeout(5000)
  page.on('pageerror', (err) => errors.push(err.message))
  const selector = (key) => '[data-do="' + key + '"]'
  const click = (key) =>
    page
      .locator(selector(key) + ':visible')
      .first()
      .click()
  const close = () => page.keyboard.press('Escape')
  const numbers = (scope) => page.locator(scope + ' .marker:visible').allTextContents()
  const openNode = async (target) => {
    const address = await target.getAttribute('data-value')
    await target.click()
    await page.locator('#path .crumbs').waitFor()
    await page.locator('article').first().waitFor()
    assert.equal(await page.inputValue('#query'), address)
    assert.equal(await page.locator('dialog').isVisible(), false)
  }
  const count = async (n) => page.waitForFunction((n) => document.querySelectorAll('article').length === n, n)
  await page.goto(url)
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  await count(20)
  assert.match(await page.locator('#feed').innerText(), /25,500,000 USDC/)
  assert.match(await page.locator('#feed').innerText(), /March 23, 2022/)
  assert.equal(await page.inputValue('#query'), '')
  assert.match(await page.locator('#submit').innerText(), /Search live · Key required/)
  assert.match(await page.locator('#case-bar').innerText(), /No key needed/)
  assert.equal(await page.getByRole('button', { name: /Bridge withdrawal · 25,500,000 USDC/ }).count(), 1)
  await page.keyboard.press('Tab')
  assert.equal(await page.locator(':focus').getAttribute('data-do'), 'skip-map')
  await page.keyboard.press('Enter')
  await page.locator('dialog .map').waitFor()
  await close()
  assert.equal(await page.locator(':focus').getAttribute('data-do'), 'skip-map')
  await click('live')
  assert.equal(
    await page.inputValue('#query'),
    await page.locator('#subject .copy').getAttribute('data-text')
  )
  await page.locator('#submit').click()
  await page.locator('#keyForm').waitFor()
  await close()
  await click('clear')
  await click('filter')
  await page.selectOption('#f-form [name=period]', '7')
  await page.locator('#f-form .primary').click()
  await count(0)
  assert.match(await page.locator('#notice').innerText(), /Last 7 days/)
  assert.match(await page.locator('#feed').innerText(), /March 2022/)
  assert.equal(await page.locator('button[data-do="reset"]:visible').count(), 1)
  await click('reset')
  await count(20)
  const archive = require('../data/cases.json')
  const config = await (await page.request.get(url + '/api/config')).json()
  assert.deepEqual(
    config.cases.map((c) => c.id),
    ['ronin']
  )
  await click('mode')
  assert.equal(await page.locator('dialog [data-do=case]').count(), 1)
  await click('case')
  await count(20)
  assert.equal(await page.locator('#graph .map-node').count(), 5)
  assert.equal(await page.locator('#graph .role-wallet').count(), 3)
  assert.equal(await page.locator('#graph .role-bridge').count(), 1)
  assert.equal(await page.locator('#graph .role-dex').count(), 2)
  assert.equal(await page.locator('#networkMenu [data-do=picknet]').count(), 7)
  assert.equal(await page.locator('[data-do=picknet][data-value="10"]').count(), 0)
  assert.deepEqual(await numbers('#graph'), ['1', '2', '3', '4', '5'])
  const firstMarker = page.locator('#graph .marker').first()
  assert.match(await firstMarker.getAttribute('aria-label'), /^Map link 1/)
  await firstMarker.focus()
  assert.equal(await page.locator('article .flow-badge.linked').count(), 2)
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('.flow-row').count(), 2)
  await click('flow-tx')
  assert.match(await page.locator('dialog .full-hash').innerText(), /0xc28f/)
  await click('dialog-back')
  assert.equal(await page.locator('.flow-row').count(), 2)
  await close()
  await page.locator('article .flow-badge').nth(2).click()
  assert.equal(await page.locator('.flow-row').count(), 5)
  assert.deepEqual(await page.locator('.flow-direction').allTextContents(), [
    'Outgoing',
    'Outgoing',
    'Incoming',
    'Outgoing',
    'Incoming',
  ])
  await close()
  await click('filter')
  await page.selectOption('#f-form [name=order]', 'desc')
  await page.locator('#f-form .primary').click()
  assert.equal(await page.locator('article .flow-badge').last().textContent(), '1')
  assert.match(await firstMarker.getAttribute('aria-label'), /Ronin Bridge/)
  const full = await report(page)
  assert.equal(full.bytes.match(/\/S \/Figure /g).length, 26)
  assert.equal(full.bytes.match(/\/Alt <FEFF/g).length, 26)
  assert.deepEqual(
    full.links,
    archive[0].items.map((t) => t.hash)
  )
  if (full.text) {
    assert.match(full.text, /20 transactions · 26 transfers/)
    assert.match(full.text, /11,000,000 USDC/)
    assert.match(full.text, /14,500,000 USDC/)
    assert.match(full.text, /8,564\.680189130746195534 ETH/)
    assert.match(full.text, /Reading guide and sources/)
  }
  await click('reset')
  await click('case-path')
  assert.deepEqual(await numbers('dialog'), ['1', '2', '3', '4'])
  assert.match(await page.locator('#modal-title').innerText(), /Case overview/)
  await page.locator('dialog .horizontal .marker').first().click()
  assert.match(await page.locator('#modal-title').innerText(), /Case link 1/)
  assert.equal(await page.locator('.flow-row').count(), 2)
  assert.match(await page.locator('.flow-row').first().innerText(), /USDC/)
  await close()
  assert.match(await page.locator('dialog').innerText(), /8,564\.680189130746195534 ETH/)
  assert.equal(await page.locator('dialog .evidence').count(), 2)
  await page.locator('dialog summary').first().click()
  assert.equal(await page.locator('dialog .flow-line').count(), 16)
  await close()
  const swap = page.locator('[data-do="category"][data-value="swap"]')
  await swap.focus()
  await page.keyboard.press('Enter')
  await count(6)
  assert.equal(await page.locator(':focus').getAttribute('data-value'), 'swap')
  await page.keyboard.press('Tab')
  assert.equal(await page.locator(':focus').getAttribute('data-value'), 'lp')
  assert.equal(await page.locator('#result-count').innerText(), 'Showing 6 of 20 transactions')
  assert.equal(await page.locator('.export').getAttribute('aria-label'), 'Download PDF · 6 transactions')
  const swaps = await report(page)
  assert.deepEqual(
    swaps.links,
    archive[0].items.filter((t) => t.actions.some((a) => a.kind === 'swap')).map((t) => t.hash)
  )
  if (swaps.text) {
    assert.match(swaps.text, /6 of 20 loaded transactions/)
    assert.doesNotMatch(swaps.text, /173,600 ETH|25,500,000 USDC/)
  }
  assert.deepEqual(await numbers('#graph'), ['1', '2'])
  await openNode(page.locator('#graph .map-node').filter({ hasText: 'Uniswap V3' }))
  await count(3)
  await page.goBack()
  await count(6)
  assert.equal(await swap.getAttribute('aria-pressed'), 'true')
  await page.goForward()
  await count(3)
  await click('step')
  await count(6)
  assert.equal(await page.locator('[data-do=category][data-value=swap]').getAttribute('aria-pressed'), 'true')
  await page.locator('[data-do="category"][data-value="all"]').click()
  await count(20)
  await click('expand')
  const point = await page
    .locator('dialog .edge .line')
    .first()
    .evaluate((path) => {
      const p = path.getPointAtLength(path.getTotalLength() * 0.32).matrixTransform(path.getScreenCTM())
      return [p.x, p.y]
    })
  await page.mouse.click(...point)
  await page.locator('.flow-row').first().waitFor()
  await close()
  await openNode(page.locator('dialog [data-do="node"]').first())
  await count(2)
  await click('step')
  await count(20)
  await page.locator('#graph .map-center').click()
  await count(14)
  await click('step')
  await count(20)
  await click('favorite')
  await page.reload()
  await count(20)
  assert.equal(await page.locator(selector('favorite')).getAttribute('aria-pressed'), 'true')
  await click('exercises')
  await click('demo')
  await count(27)
  await page.locator('[data-do=category][data-value=lp]').click()
  await count(3)
  await page.locator('#graph .role-lp [data-tip=lp]').hover()
  assert.match(await page.locator('#tooltip').innerText(), /Liquidity pool/)
  await page.mouse.move(1, 1)
  await page.locator('#graph .marker').last().click()
  assert.equal(await page.locator('dialog .flow-row').count(), 3)
  await close()
  const lp = page.locator('article.lp button.info').first()
  const touch = await lp.boundingBox()
  assert(touch.width >= 28 && touch.height >= 28)
  await lp.hover()
  assert.match(await page.locator('#tooltip').innerText(), /Liquidity pool/)
  await page.mouse.move(1, 1)
  await lp.focus()
  await page.locator('#tooltip').waitFor()
  await close()
  await page.locator('article.lp h3 button').first().click()
  assert.equal(await page.locator('dialog .move').count(), 2)
  await page.locator('dialog [data-kind=token]').first().click()
  await page.locator('#path .crumbs').waitFor()
  await click('step')
  await count(3)
  await page.locator('[data-do=category][data-value=contract]').click()
  await count(2)
  assert.match(await page.locator('#graph .role-contract').first().innerText(), /Smart contract/)
  await click('favorites')
  await page.locator('dialog [data-do=open]').click()
  await count(20)
  await page.locator('article h3 button[data-do=details]').nth(1).click()
  await click('forward')
  await count(5)
  assert.equal(await page.locator('.ceiling').count(), 5)
  const trace = await report(page)
  if (trace.text) assert.match(trace.text, /Maximum amount attributable to this path/)
  await click('step')
  await count(20)
  await click('guide')
  await click('demo')
  await count(27)
  const sample = await report(page)
  assert.deepEqual(sample.links, [])
  if (sample.text) {
    assert.match(sample.text, /Practice exercise/)
    assert.match(sample.text, /liquidity pool/)
    assert.match(sample.text, /linked step/)
  }
  await click('sample-flow')
  await page.locator('.flow-message').waitFor()
  assert.match(await page.locator('.flow-message').innerText(), /100 USDC .* 2 paths/)
  assert.deepEqual(await numbers('dialog'), ['1', '2', '3', '4'])
  await page.setViewportSize({ width: 320, height: 820 })
  assert(await page.locator('.branch-scroll').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.locator('.horizontal .marker').last().click()
  await count(1)
  assert.match(await page.locator('#kind').innerText(), /Transaction/)
  assert.match(await page.locator('#network').innerText(), /BNB/)
  await click('step')
  await count(27)
  await page.locator('article.bridge h3 button').first().click()
  await page.locator('dialog .bridge-details button').click()
  assert.match(await page.locator('dialog .bridge-details').innerText(), /Deposit observed/)
  await close()
  await click('network')
  await page.locator('[data-do=picknet][data-value="56"]').click()
  await page.locator('#submit').click()
  await count(5)
  assert.match(await page.locator('#feed').innerText(), /BNB/)
  assert.doesNotMatch(await page.locator('#feed').innerText(), /ETH/)
  await click('guide')
  await page.locator('[data-do=demo][data-value="101"]').click()
  await count(5)
  const solWallet = await page.inputValue('#query')
  const solReport = await report(page)
  if (solReport.text) assert.match(solReport.text, /received 100 USDC and sent 100 USDC/)
  assert.match(await page.locator('#network').innerText(), /Solana/)
  await openNode(page.locator('#graph .programs button'))
  await count(2)
  assert.equal(await page.locator('#graph .map-center .role-program').count(), 1)
  await click('step')
  await count(5)
  await click('sample-flow')
  await page.locator('.flow-message').waitFor()
  assert.match(await page.locator('.flow-message').innerText(), /100 USDC .* 2 paths/)
  await close()
  await page.locator('article h3 [data-do=details]').first().click()
  assert.match(await page.locator('dialog').innerText(), /0\.000005 SOL/)
  const signature = await page.locator('dialog [data-kind=transaction]').getAttribute('data-value')
  await page.locator('dialog [data-kind=token]').click()
  await count(5)
  assert.equal(await page.inputValue('#query'), 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
  assert.equal(await page.locator('#graph .map-center .role-token').count(), 1)
  const solana = await report(page)
  if (solana.text) {
    assert(solana.text.includes(signature))
    assert.match(solana.text, /0\.000005 SOL/)
  }
  await click('step')
  await count(5)
  await openNode(page.locator('#graph .map-node').first())
  await click('step')
  await page.locator('#path').waitFor({ state: 'hidden' })
  assert.equal(await page.inputValue('#query'), solWallet)
  await click('network')
  await page.locator('[data-do=picknet][data-value="1"]').click()
  await click('kind')
  await page.locator('[data-do=pickkind][data-value=transaction]').click()
  await page.locator('#submit').click()
  await count(1)
  await page.fill('#query', '0xBAD')
  await page.locator('#submit').click()
  await page.locator('#search-error').waitFor()
  await page.fill('#query', '0x' + 'b'.repeat(64))
  await page.locator('#submit').click()
  await page.locator('#keyForm').waitFor()
  let hits = 0
  const testKey = 'test_Key-123456'
  await page.route('**/api/activity', (route) => {
    const args = route.request().postDataJSON()
    if (args.demo || args.case_id) return route.continue()
    assert.equal(args.key, testKey)
    assert.equal(args.kind, 'transaction')
    hits++
    return route.fulfill({ status: 502, json: { message: 'Simulated rejection' } })
  })
  await page.fill('#key0', testKey)
  await page.locator('#keyForm .primary').click()
  await page.locator('#notice .warn').waitFor()
  assert.equal(hits, 1)
  assert.equal(await page.locator('article').count(), 0)
  assert(await page.locator(selector('export')).isDisabled())
  const persisted = await page.evaluate(() =>
    JSON.stringify([
      window.history.state,
      localStorage,
      sessionStorage,
      document.body.innerText,
      location.href,
    ])
  )
  assert(!persisted.includes(testKey))

  // An isolated counterparty on a multi-chain search opens on the actual
  // network. Going back must not consume more API requests.
  await page.unroute('**/api/activity')
  const origin = '0x' + 'a'.repeat(40)
  const recipient = '0x' + 'b'.repeat(40)
  const calls = []
  await page.route('**/api/activity', (route) => {
    const args = route.request().postDataJSON()
    if (args.demo || args.case_id) return route.continue()
    assert.equal(args.key, testKey)
    calls.push([args.chain, args.value])
    const tx = {
      chain: 8453,
      time: 1700000000,
      hash: '0x' + 'b'.repeat(64),
      block: 321,
      status: 'success',
      actions: [],
      moves: [{ id: 'm1', from: origin, to: recipient, raw: '50000000', decimals: 6, symbol: 'USDC' }],
    }
    return route.fulfill({ json: { items: args.chain === 8453 ? [tx] : [], next: {}, warnings: [] } })
  })
  await click('kind')
  await page.locator('[data-do=pickkind][data-value=wallet]').click()
  await click('network')
  await page.locator('[data-do=picknet][data-value="0"]').click()
  await page.fill('#query', origin)
  await page.locator('#submit').click()
  await count(1)
  await page.locator('#notice .busy').waitFor({ state: 'hidden' })
  assert.equal(calls.length, 5)
  const live = await report(page)
  assert.deepEqual(live.links, ['0x' + 'b'.repeat(64)])
  assert(!live.bytes.includes(testKey))
  if (live.text) {
    assert(!live.text.includes(testKey))
    assert.match(live.text, /sent 50 USDC/)
  }
  assert.equal(calls.length, 5)
  assert.deepEqual(
    calls.map(([id]) => id).sort((a, b) => a - b),
    [1, 56, 137, 8453, 42161]
  )
  await openNode(page.locator('#graph .map-node'))
  assert.deepEqual(calls.at(-1), [8453, recipient])
  assert.match(await page.locator('#network').innerText(), /Base/)
  await page.goBack()
  await page.locator('#path').waitFor({ state: 'hidden' })
  await count(1)
  assert.equal(await page.inputValue('#query'), origin)
  assert.equal(calls.length, 6)
  await page.fill('#query', signature)
  assert.equal(await page.inputValue('#query'), signature)
  assert.match(await page.locator('#kind').innerText(), /Transaction/)
  assert.match(await page.locator('#network').innerText(), /Solana/)
  await page.locator('#submit').click()
  await page.locator('#notice .busy').waitFor({ state: 'hidden' })
  assert.deepEqual(calls.slice(6), [[101, signature]])
  await page.fill('#query', solWallet)
  await page.locator('#submit').click()
  await page.locator('#notice .busy').waitFor({ state: 'hidden' })
  assert.deepEqual(calls.at(-1), [101, solWallet])
  // A single transaction can span several pages. Its last transfer, missing
  // receipts and coverage notices must survive pagination.
  await page.unroute('**/api/activity')
  await page.route('**/api/activity', (route) => {
    const tx = {
      chain: 8453,
      time: 1700000000,
      block: 321,
      hash: '0x' + 'c'.repeat(64),
      status: 'unverified',
      actions: [],
      moves: Array.from({ length: 75 }, (_, n) => ({
        id: String(n),
        from: origin,
        to: recipient,
        raw: String(n + 1),
        decimals: 0,
        symbol: 'TEST',
      })),
    }
    return route.fulfill({
      json: {
        items: [tx, { ...tx, time: 1700000001, hash: '0x' + 'd'.repeat(64), status: 'failed', moves: [] }],
        warnings: ['Simulated partial history.'],
        next: { out: 'private-cursor' },
      },
    })
  })
  await click('network')
  await page.locator('[data-do=picknet][data-value="8453"]').click()
  await page.fill('#query', origin)
  await page.locator('#submit').click()
  await count(2)
  const long = await report(page)
  if (long.text) {
    assert.match(long.text, /75 TEST/)
    assert.match(long.text, /Unverified/)
    assert.match(long.text, /Failed transaction/)
    assert.match(long.text, /Simulated partial history/)
    assert.match(long.text, /More pages are available on Base/)
    assert(!long.text.includes('private-cursor'))
  }
  await page.unroute('**/api/activity')
  await page.reload()
  await count(20)
  await click('keys')
  assert(!(await page.locator('#key0').inputValue()))
  assert(!(await page.locator(selector('forget')).count()))
  await close()
  for (const width of [1440, 1024, 800, 640, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 820 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert(await page.locator('#filters').evaluate((el) => el.clientWidth >= el.scrollWidth))
    if (width <= 390) {
      await click('toggle-search')
      assert(await page.locator('#query').isVisible())
      await click('toggle-search')
      await page.getByRole('button', { name: /Bridge withdrawal · 25,500,000 USDC/ }).click()
      const actions = page.locator('.trace-actions button')
      assert.deepEqual(
        (await actions.allTextContents()).map((s) => s.trim()),
        ['Trace USDC · 2 steps', 'Earlier receipts', 'Later transfers']
      )
      assert(
        await actions.evaluateAll((buttons) =>
          buttons.every((b) => b.scrollWidth <= b.clientWidth && b.offsetHeight >= 44)
        )
      )
      await click('branches')
      await page.locator('.flow-message').waitFor()
      assert.equal(await page.locator('#modal-title').innerText(), 'USDC only · 2 steps')
      assert.equal(await page.locator('.destinations li').count(), 3)
      await page.locator('dialog [data-do=pan][data-value="1"]').click()
      assert(await page.locator('.branch-scroll').evaluate((el) => el.scrollLeft > 0))
      assert(await page.locator('dialog').evaluate((el) => el.clientWidth >= el.scrollWidth))
      await close()
      assert.equal(await page.locator(':focus').getAttribute('data-do'), 'branches')
      await close()
    }
    await click('case-path')
    assert.deepEqual(await numbers('dialog'), ['1', '2', '3', '4'])
    assert(
      await page.evaluate(() =>
        ['dialog', '.branch-scroll'].every(
          (sel) => document.querySelector(sel).scrollWidth <= document.querySelector(sel).clientWidth
        )
      )
    )
    await close()
    await click('expand')
    assert.deepEqual(await numbers('dialog'), ['1', '2', '3', '4', '5'])
    assert(
      await page.locator('dialog .map button').evaluateAll((buttons) =>
        buttons.every((b) => {
          const { x, y, width, height } = b.getBoundingClientRect()
          return document.elementFromPoint(x + width / 2, y + height / 2)?.closest('button') === b
        })
      )
    )
    if (width === 320) {
      await page.locator('dialog .marker').first().click()
      assert.equal(await page.locator('.flow-row').count(), 2)
      await close()
      await openNode(page.locator('dialog .map-node').nth(1))
      await count(8)
      await click('step')
      await count(20)
    } else await close()
  }
  assert.deepEqual(errors, [])
}

async function main() {
  const path = resolve('target/debug/ariadne' + (process.platform === 'win32' ? '.exe' : ''))
  const server = spawn(path, [], { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] })
  let browser
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => {
        throw Error('Server did not start')
      }),
    ])
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
    const page = await browser.newPage({ locale: 'en-US', timezoneId: 'Europe/Paris' })
    await verify(page)
    console.log('Browser checks passed')
  } finally {
    await browser?.close()
    server.kill()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
