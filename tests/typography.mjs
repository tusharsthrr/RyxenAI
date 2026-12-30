// Start Vite first. These fixtures keep account and model traffic local.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' })
try {
  for (const [width, height, size] of [
    [320, 568, 16],
    [390, 844, 16],
    [390, 844, 20],
    [768, 1024, 16],
    [844, 390, 16],
    [1440, 900, 16],
    [2560, 1440, 16],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: width <= 800,
      hasTouch: width <= 800,
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(6000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const button = (name) => page.getByRole('button', { name, exact: true }).first()
    await page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() {
          this.onstart()
        }
        stop() {
          this.onresult({ results: [[{ transcript: 'Test message' }]] })
          this.onend()
        }
        abort() {
          this.onend()
        }
      }
    })
    await page.route('**/api/**', (r) =>
      r.fulfill({
        json:
          r.request().method() === 'POST'
            ? { message: '**Example**\n\n```js\nconst x = 2;\n```' }
            : { authenticated: false, status: 'ok', ai: { status: 'ok', providerReachable: true } },
      }),
    )
    await page.goto('http://127.0.0.1:5173/')
    await page.addStyleTag({ content: ':root{font-size:' + size + 'px}' })
    await page.locator('h1').waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.title(), 'RyxenAI')
    assert.equal(
      await page.locator('footer').innerText(),
      '© 2026 RyxenAI. Built by Tushar Kumar Suthar.',
    )
    const verify = async (selector) => {
      await page.locator(selector).first().waitFor()
      const bad = await page
        .locator(selector)
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (n) =>
                n.clientWidth &&
                (n.scrollWidth > n.clientWidth + 1 ||
                  !getComputedStyle(n).fontFamily.includes('Inter Variable')),
            )
            .map((n) => n.tagName + '.' + n.className),
        )
      assert.deepEqual(bad, [], width + 'px ' + selector + ' ' + bad)
    }
    await verify('main,header,.welcome,h1,.composer,.suggestions,footer')
    assert.ok(await page.evaluate(() => document.fonts.check('500 16px "Inter Variable"', 'RyxenAI')))
    await button('Sign in').click()
    await verify('dialog,dialog h2,.auth,form')
    await button('Create an account').click()
    await verify('dialog,.auth,form')
    await page.keyboard.press('Escape')
    for (const name of ['Settings', 'Source research', 'Writing agent']) {
      if (width <= 800) await button('Sessions').click()
      await button(name).click()
      await verify('dialog,.sheet,h2')
      await page.keyboard.press('Escape')
    }
    await button('Toggle theme').click()
    await button('Dictate').click()
    await page.getByText('Listening…', { exact: true }).first().waitFor()
    await button('Stop listening').click()
    assert.equal(await page.locator('textarea').inputValue(), 'Test message')
    await button('Send').click()
    await page.locator('pre code').waitFor()
    await verify('article,article p,.bubble,.tools,.actions')
    assert.match(
      await page.locator('pre code').evaluate((el) => getComputedStyle(el).fontFamily),
      /monospace/,
    )
    assert.deepEqual(errors, [])
    console.log('Passed', width, height, size)
    await page.close()
  }
} finally {
  await browser.close()
}
