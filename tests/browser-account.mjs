// Landing, prices, sign-in and profile in Chrome, at computer, tablet and phone widths. Google is a local stand-in.
import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { boot } from './helpers.mjs'

const shots = process.env.SHOTS
const s = await boot(56500, 'account', {}, { oauth: true })
process.env.VITE_SUPABASE_URL = s.url
process.env.VITE_SUPABASE_ANON_KEY = s.anonKey
const { createServer } = await import('vite')
// Its own cache, so it can run beside the other browser test.
const vite = await createServer({ root: path.resolve(import.meta.dirname, '..'), cacheDir: '.local/vite-account', server: { port: 56510 }, logLevel: 'error' })
await vite.listen()
const base = 'http://localhost:56510'
const browser = await chromium.launch({ channel: 'chrome' })
const problems = []
const open = async (width, height) => {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/status of 400/.test(m.text()) && problems.push(m.text()))
  return page
}
const shot = async (page, name, fullPage = true) => {
  if (!shots) return
  await page.evaluate(async () => { for (const i of document.images) { i.loading = 'eager'; await i.decode().catch(() => {}) } })
  await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/${name}.png`, fullPage })
}
const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} scrolls sideways at ${page.viewportSize().width}px`)
const step = (t) => console.log('ok', t)
const p = await open(1440, 900)
let failed
try {
  await p.goto(base)
  await p.getByRole('heading', { level: 1 }).waitFor()
  assert.ok(await p.evaluate(async () => { const i = document.querySelector('.hero img'); await i.decode(); return i.naturalWidth > 900 }), 'hero photograph loads')
  await shot(p, 'a-landing')
  await shot(p, 'a-landing-first', false)
  for (const id of ['how', 'features', 'benefits', 'pricing']) assert.equal(await p.locator(`section#${id}`).count(), 1, id)
  await p.goto('about:blank')
  await p.goto(`${base}/#pricing`)
  await p.getByRole('heading', { name: 'Compare the plans' }).waitFor()
  assert.ok(await p.evaluate(() => Math.abs(document.getElementById('pricing').getBoundingClientRect().top - 68) < 12), 'a link to the prices opens at the prices')
  const slider = p.getByRole('slider')
  await slider.fill('5')
  await p.getByText('₹7,188').waitFor()
  await slider.fill('6')
  await p.getByText('₹17,988').waitFor()
  step('landing, prices and cost estimate')

  await p.goto(`${base}/login`)
  await shot(p, 'a-login')
  await p.getByRole('button', { name: 'Continue with Apple' }).click()
  await p.getByRole('alert').getByText('Sign-in was cancelled.').waitFor()
  await p.goto(`${base}/signup`)
  await shot(p, 'a-signup')
  const card = () => p.locator('main').evaluate((m) => { const r = m.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) })
  const signup = await card()
  await p.getByRole('link', { name: 'Sign in' }).click()
  await p.getByRole('heading', { name: 'Sign in' }).waitFor()
  assert.deepEqual(await card(), signup, 'sign in and create account share one layout')
  await p.getByRole('link', { name: 'Back' }).click()
  await p.getByRole('heading', { name: /Your customer rejected a lot/ }).waitFor()
  await p.goto(`${base}/signup`)
  await p.getByRole('button', { name: 'Continue with Google' }).click()
  await p.getByRole('heading', { name: 'Your workshop' }).waitFor()
  await p.getByRole('link', { name: 'Back' }).click()
  await p.getByRole('banner').getByRole('link', { name: 'Open Setu' }).click() // back out of setting up, and in again
  await p.getByRole('heading', { name: 'Your workshop' }).waitFor()
  assert.equal(await p.getByLabel('Your name').inputValue(), 'Meera Joshi', 'the name comes from Google')
  await p.getByLabel('Workshop name').fill('Joshi Auto Parts')
  await p.getByRole('button', { name: 'Continue' }).click()
  await p.getByRole('heading', { name: 'Start with a rejection' }).waitFor()
  await p.goto(`${base}/app/profile`)
  await p.getByText('google@test.local').waitFor()
  assert.equal(await p.getByRole('heading', { name: 'Change password' }).count(), 0, 'no password form for a Google account')
  await p.getByRole('button', { name: 'Sign out' }).click()
  await p.getByRole('heading', { name: /Your customer rejected a lot/ }).waitFor()
  await p.goto(`${base}/app`)
  await p.getByRole('heading', { name: /Your customer rejected a lot/ }).waitFor() // signed out, the app opens at the landing page
  await p.getByRole('link', { name: 'Sign in' }).click()
  await p.getByRole('button', { name: 'Continue with Google' }).click()
  await p.getByRole('heading', { name: 'Command Centre' }).waitFor()
  step('Google: sign up, sign out, and straight back to the workshop; Apple cancelled')

  const q = await open(1280, 860)
  await q.goto(`${base}/signup`)
  await q.getByLabel('Email').fill('owner@test.local')
  await q.getByLabel('Password', { exact: true }).fill('correct horse 1')
  await q.getByRole('button', { name: 'Show password' }).click()
  assert.equal(await q.getByLabel('Password', { exact: true }).getAttribute('type'), 'text')
  await q.getByRole('button', { name: 'Create account' }).click()
  await q.getByLabel('Workshop name').fill('Kaveri Precision')
  await shot(q, 'a-welcome', false)
  await q.getByLabel('Your name').fill('Asha Patil')
  await q.getByRole('button', { name: 'Continue' }).click()
  await shot(q, 'a-start', false)
  await q.getByRole('button', { name: 'Try a sample' }).click()
  await q.getByRole('heading', { name: /Flange/ }).waitFor()
  await q.getByRole('link', { name: 'Your profile' }).click()
  await q.getByRole('heading', { name: 'Your profile' }).waitFor()
  const png = await p.screenshot({ clip: { x: 0, y: 0, width: 700, height: 500 } })
  await q.locator('input[type=file]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png })
  await q.getByRole('button', { name: 'Remove photo' }).waitFor()
  await q.getByLabel('Your name').fill('Asha S Patil')
  await q.getByRole('button', { name: 'Save', exact: true }).click()
  await q.getByRole('link', { name: 'Your profile' }).getByText('Asha S Patil').waitFor()
  await q.reload()
  await q.getByRole('button', { name: 'Remove photo' }).waitFor()
  assert.equal(await q.locator('img[src^="data:image/jpeg"]').count(), 2, 'photo is kept, on the page and in the sidebar')
  await shot(q, 'a-profile')
  await q.getByLabel('Current password').fill('not this one')
  await q.getByLabel('New password').fill('better horse 22')
  await q.getByRole('button', { name: 'Change password' }).click()
  await q.getByText('The current password is wrong.').waitFor()
  await q.getByLabel('Current password').fill('correct horse 1')
  await q.getByRole('button', { name: 'Change password' }).click()
  await q.getByText('Password changed').waitFor()
  await q.getByRole('button', { name: 'Sign out' }).click()
  await q.getByRole('link', { name: 'Sign in' }).click()
  await q.getByLabel('Email').fill('owner@test.local')
  await q.getByLabel('Password', { exact: true }).fill('better horse 22')
  await q.getByRole('button', { name: 'Sign in', exact: true }).click()
  await q.getByRole('heading', { name: 'Command Centre' }).waitFor()
  await shot(q, 'a-command')
  step('profile: photo, name, password, and signing in with the new one')

  await q.goto(`${base}/app/rejections/new`)
  assert.ok(await q.getByRole('radio', { name: 'Existing customer' }).isDisabled(), 'no customers of their own yet')
  await q.getByLabel('Customer name').fill('Orbit Drives')
  await q.getByLabel('Contact person (optional)').fill('Nita Rao')
  await shot(q, 'a-new')
  await q.getByRole('textbox', { name: 'Or paste the email' }).fill('Lot rejection\nPart name: Drive shaft\nDefect: Runout 0.09 mm, limit 0.05 mm\nQuantity rejected: 3\n')
  await q.getByRole('button', { name: 'Read the rejection' }).click()
  const pieces = q.getByLabel('Pieces rejected'), top = async () => Math.round((await pieces.boundingBox()).y)
  await pieces.waitFor()
  const before = await top()
  for (const l of ['Part number', 'Lot']) await q.getByLabel(l, { exact: true }).fill('X-1')
  await q.getByLabel('Defect').fill('Runout 0.09 mm\ntwo\nthree\nfour\nfive\nsix')
  assert.equal(await top(), before, 'fields stay still while typing')
  await pieces.click(); await q.mouse.wheel(0, 120); await q.waitForTimeout(150)
  assert.equal(await pieces.inputValue(), '3', 'scrolling does not change a number')
  await pieces.pressSequentially('5a'); assert.equal(await pieces.inputValue(), '35', 'only digits')
  const on = q.getByLabel('Rejected on')
  await on.focus(); await q.keyboard.press('Enter')
  await q.getByRole('dialog', { name: 'Calendar' }).waitFor()
  await shot(q, 'a-calendar', false)
  await q.getByRole('button', { name: 'Today' }).click()
  const today = await on.getAttribute('value')
  await on.click(); await q.locator(`[data-day="${today}"]:focus`).waitFor()
  await q.keyboard.press('ArrowLeft'); await q.keyboard.press('Enter')
  assert.equal(+new Date(today) - +new Date(await on.getAttribute('value')), 86_400_000, 'arrow keys move by a day')
  await q.getByRole('button', { name: 'Details are right' }).click()
  await q.getByText('Who ran this job?').waitFor()
  await q.getByRole('button', { name: 'Details', exact: true }).click()
  assert.equal(await pieces.inputValue(), '35')
  assert.ok(await on.getAttribute('value'), 'the date is saved')
  await shot(q, 'a-details')
  await q.getByRole('main').getByRole('link', { name: 'Rejections' }).click()
  await q.getByRole('heading', { name: 'Rejections' }).waitFor()
  await q.goto(`${base}/app/rejections/new`)
  assert.ok(await q.getByRole('radio', { name: 'Existing customer' }).isChecked())
  await q.getByRole('combobox').click()
  await q.getByRole('option', { name: 'Orbit Drives' }).click()
  await q.getByRole('textbox', { name: 'Or paste the email' }).fill('Part name: Gear\nLot number: G-1\nDefect: Burr on tooth\n')
  await q.getByRole('button', { name: 'Read the rejection' }).click()
  await q.getByRole('heading', { name: 'Gear, lot G-1' }).waitFor()
  await q.getByRole('button', { name: 'Delete rejection' }).click()
  await q.getByRole('button', { name: 'Delete', exact: true }).click()
  await q.getByRole('heading', { name: 'Rejections' }).waitFor()
  await q.goto(`${base}/app/customers`)
  await q.getByText('Orbit Drives').first().waitFor()
  assert.equal(await q.getByText('Orbit Drives').count(), 1, 'the customer is added once')
  step('new and existing customers, steady fields, calendar, back and delete')

  const PAGES = ['/app', '/app/customers', '/app/rejections', '/app/rejections?view=workflow', '/app/rejections/new', '/app/people', '/app/settings', '/app/profile']
  for (const [w, h] of [[320, 640], [390, 844], [820, 1180]]) {
    await q.setViewportSize({ width: w, height: h })
    for (const url of PAGES) {
      await q.goto(base + url)
      await q.getByRole('heading', { level: 1 }).waitFor()
      await q.waitForLoadState('networkidle')
      await fits(q, url)
      if (w === 390) await shot(q, `m${url.replaceAll(/[/?=]/g, '-')}`, false)
      if (w < 768) {
        // Scrolled to the end, the last control must sit clear of the bottom bar.
        const hidden = await q.evaluate(() => { scrollTo(0, 1e6); const last = [...document.querySelectorAll('main :is(a, button, input)')].filter((e) => e.offsetParent).at(-1); return last ? last.getBoundingClientRect().bottom - document.querySelector('nav.fixed').getBoundingClientRect().top : 0 })
        assert.ok(hidden <= 0, `${url} hides a control behind the bottom bar at ${w}px`)
      }
    }
  }
  await q.setViewportSize({ width: 390, height: 844 })
  await q.goto(`${base}/app`)
  await q.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Rejections' }).click()
  await q.getByRole('heading', { name: 'Rejections' }).waitFor()
  await q.getByText(/Bearing housing|Flange/).first().click()
  await q.getByRole('navigation', { name: 'Steps' }).waitFor()
  await fits(q, 'case'); await shot(q, 'm-case', false)
  step('every app page at phone and tablet widths, with the bottom bar')

  for (const [w, h] of [[320, 640], [390, 844], [820, 1180], [1024, 768]]) {
    const m = await open(w, h)
    for (const url of ['/', '/login', '/signup', '/forgot']) { await m.goto(base + url); await m.getByRole('heading', { level: 1 }).waitFor(); await fits(m, url); if (w === 390 || (w === 820 && url === '/')) await shot(m, `w${w}${url.replaceAll('/', '-')}`) }
    if (w === 390) {
      await m.goto(base)
      await m.getByRole('button', { name: 'Menu' }).click()
      await shot(m, 'w390-menu', false)
      await m.getByRole('link', { name: 'Pricing', exact: true }).click()
      assert.ok(await m.evaluate(() => scrollY > 1000))
      assert.equal(await m.getByRole('link', { name: 'Benefits' }).count(), 0, 'the menu closes')
    }
    await m.context().close()
  }
  step('landing and sign-in at phone and tablet widths, with the menu')
  assert.deepEqual(problems, [])
  step('no errors in the browser console')
} catch (e) {
  failed = e
  if (shots) await p.screenshot({ path: `${shots}/fail.png` })
} finally {
  await browser.close(); await vite.close(); await s.stop()
}
if (failed) { console.error(failed.message, '\n', problems.join('\n')); process.exit(1) }
process.exit(0)
