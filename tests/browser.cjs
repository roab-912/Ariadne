const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { resolve } = require('node:path')
const url = 'http://127.0.0.1:8787'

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
  const count = async (n) => page.waitForFunction((n) => document.querySelectorAll('article').length === n, n)
  await page.goto(url)
  await count(20)
  assert.equal(await page.locator('#graph .map-node').count(), 5)
  await click('case-path')
  assert.match(await page.locator('dialog').innerText(), /8.564,680189130746195534 ETH/)
  assert.equal(await page.locator('dialog .evidence').count(), 2)
  await page.locator('dialog summary').first().click()
  assert.equal(await page.locator('dialog .flow-line').count(), 16)
  await close()
  await page.locator('[data-do="category"][data-value="swap"]').click()
  await count(6)
  await page.locator('[data-do="category"][data-value="all"]').click()
  await count(20)
  await click('expand')
  await page.locator('dialog [data-do="node"]').first().click()
  await page.locator('#notice .note').waitFor()
  await click('reset')
  await count(20)
  await click('favorite')
  await page.reload()
  await count(20)
  assert.equal(await page.locator(selector('favorite')).getAttribute('aria-pressed'), 'true')
  await page.locator('[data-do=case][data-value=poly]').first().click()
  await count(14)
  const lp = page.locator('article.lp button.info').first()
  await lp.hover()
  assert.match(await page.locator('#tooltip').innerText(), /Poche de liquidité/)
  await page.mouse.move(1, 1)
  await lp.focus()
  await page.locator('#tooltip').waitFor()
  await close()
  await page.locator('article.lp h3 button').first().click()
  assert.equal(await page.locator('dialog .move').count(), 3)
  await page.locator('dialog [data-kind=token]').first().click()
  await page.locator('#path .crumbs').waitFor()
  await click('step')
  await count(14)
  await page.locator('[data-do=case][data-value=bybit]').first().click()
  await count(13)
  await click('case-path')
  await page.locator('dialog .flow-message').waitFor()
  assert.equal(await page.locator('.horizontal .level-1').count(), 4)
  await close()
  await click('favorites')
  await page.locator('dialog [data-do=open]').click()
  await count(20)
  await page.locator('article h3 button[data-do=details]').nth(1).click()
  await click('forward')
  await count(5)
  assert.equal(await page.locator('.ceiling').count(), 5)
  await click('step')
  await count(20)
  await click('guide')
  await click('demo')
  await count(27)
  await click('sample-flow')
  await page.locator('.flow-message').waitFor()
  assert.match(await page.locator('.flow-message').innerText(), /100 USDC .* 2 chemins/)
  await close()
  await page.locator('article.bridge h3 button').first().click()
  await page.locator('dialog .bridge-details button').click()
  assert.match(await page.locator('dialog .bridge-details').innerText(), /Dépôt observé/)
  await close()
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
    return route.fulfill({ status: 502, json: { message: 'Refus simulé' } })
  })
  await page.fill('#key0', testKey)
  await page.locator('#keyForm .primary').click()
  await page.locator('#notice .warn').waitFor()
  assert.equal(hits, 1)
  assert.equal(await page.locator('article').count(), 0)
  const persisted = await page.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage, document.body.innerText, location.href])
  )
  assert(!persisted.includes(testKey))
  await page.reload()
  await count(20)
  await click('keys')
  assert(!(await page.locator('#key0').inputValue()))
  assert(!(await page.locator(selector('forget')).count()))
  await close()
  for (const width of [1440, 1024, 800, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await click('case-path')
    assert(
      await page.evaluate(
        () => document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth
      )
    )
    await close()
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
    const page = await browser.newPage({ locale: 'fr-FR', timezoneId: 'Europe/Paris' })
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
