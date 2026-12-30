// Landing, prices, sign-in and profile in Chrome, at computer, tablet and phone widths. Google is a local stand-in.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { boot } from './helpers.mjs'

const shots = process.env.SHOTS
const s = await boot(56500, 'account', {}, { oauth: true })
process.env.VITE_SUPABASE_URL = s.url
process.env.VITE_SUPABASE_ANON_KEY = s.anonKey
const { createServer } = await import('vite')
const headers = Object.fromEntries(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key, h.value]))
// Its own cache, so it can run beside the other browser test.
const vite = await createServer({ root: path.resolve(import.meta.dirname, '..'), cacheDir: '.local/vite-account', server: { port: 56510, headers }, logLevel: 'error' })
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
  assert.equal(await p.getByRole('button', { name: /^Continue with/ }).count(), 1, 'Google is the only other way in')
  await p.goto(`${base}/signup#error=access_denied`) // how a cancelled Google sign-in comes back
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
  step('Google: sign up, sign out, and straight back to the workshop; a cancelled sign-in')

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

  const add = async (text) => {
    await q.goto(`${base}/app/rejections/new`)
    await q.getByRole('combobox').click()
    await q.getByRole('option', { name: 'Orbit Drives' }).click()
    if (text) await q.getByRole('textbox', { name: 'Or paste the email' }).fill(text)
  }
  await add('10 pieces came back, hole is too big')
  await q.getByRole('button', { name: 'Read the rejection' }).click()
  await q.getByRole('button', { name: 'Details are right' }).waitFor()
  assert.equal(await q.getByLabel('Defect').inputValue(), '', 'the email is not put into Defect')
  await q.getByRole('region', { name: 'Customer’s message' }).getByText('10 pieces came back, hole is too big').waitFor()
  await shot(q, 'a-short-note')
  step('a short note is kept as the message, not as the defect')

  await add()
  await shot(q, 'a-save')
  await q.getByRole('button', { name: 'Save', exact: true }).click()
  await q.getByLabel('Part', { exact: true }).fill('Bush')
  await q.getByRole('button', { name: 'Save', exact: true }).click()
  await q.getByText('Saved', { exact: true }).last().waitFor()
  await q.reload()
  await q.getByRole('button', { name: 'Details are right' }).waitFor()
  assert.equal(await q.getByLabel('Part', { exact: true }).inputValue(), 'Bush', 'saved without finishing')
  await shot(q, 'a-saved')
  step('save without reading, and save half-filled details')

  await add()
  await shot(q, 'a-manual')
  await q.getByRole('button', { name: 'Fill in the details' }).click()
  await q.getByLabel('Defect').fill('Dent on face')
  await q.getByRole('button', { name: 'Details are right' }).click()
  await q.getByText('Who ran this job?').waitFor()
  step('no file: details typed in by hand')

  const sheet = await (await browser.newContext()).newPage()
  await sheet.setContent('<table><tr><td>Product<td>Steel shaft<tr><td>Part number<td>SS-2045<tr><td>Quantity rejected<td>275 units</table><h2>2. Reason for Rejection</h2><p>Diameter is 25.18 mm, limit 25.05 mm.</p>')
  const pdf = { name: 'table.pdf', mimeType: 'application/pdf', buffer: await sheet.pdf() }
  await sheet.context().close()
  for (const name of ['Read the rejection', 'Save']) {
    await add()
    await q.locator('input[type=file]').setInputFiles(pdf)
    await q.getByRole('button', { name, exact: true }).click()
    await q.getByRole('button', { name: 'Details are right' }).waitFor()
    assert.deepEqual(await Promise.all(['Part', 'Part number', 'Pieces rejected', 'Defect'].map((l) => q.getByLabel(l, { exact: true }).inputValue())),
      ['Steel shaft', 'SS-2045', '275', 'Diameter is 25.18 mm, limit 25.05 mm.'], name)
  }
  await shot(q, 'a-pdf-table')
  step('a PDF fills in the details, with either button')

  const rows = async () => (await s.sql.query('select count(*)::int n from cases')).rows[0].n
  const had = await rows()
  await q.route('**/functions/v1/api', (r) => r.fulfill({ status: 400, json: { error: 'Down' }, headers: { 'Access-Control-Allow-Origin': '*' } }))
  await add('Defect: Dent on face')
  await q.getByRole('button', { name: 'Read the rejection' }).click()
  await q.getByText('could not read it').waitFor()
  await q.getByRole('button', { name: 'Details are right' }).waitFor()
  await q.unroute('**/functions/v1/api')
  assert.equal(await rows(), had + 1, 'saved once')
  step('a failed read still keeps the rejection')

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

  // The phone view on a computer. The server above sends the live site's own framing rule.
  const f = await open(1280, 860)
  await f.goto(`${base}/mobile`)
  const inside = f.frameLocator('iframe')
  await inside.getByRole('heading', { name: 'Sign in' }).waitFor()
  for (const [width, height] of [[640, 800], [1280, 700], [1280, 860]]) {
    await f.setViewportSize({ width, height })
    const box = await f.locator('iframe').boundingBox(), link = await f.getByRole('link', { name: 'Full screen' }).boundingBox()
    assert.ok(box.y >= 0 && box.y + box.height <= height, `the whole phone is on the screen at ${width} x ${height}`)
    assert.ok(link.x + link.width <= box.x, `the button is beside the phone at ${width} x ${height}`)
  }
  await shot(f, 'phone-signin', false)
  await inside.getByRole('button', { name: 'Continue with Google' }).click()
  await f.getByRole('heading', { name: 'Command Centre' }).waitFor() // the whole window went to Google and came back
  await f.getByRole('link', { name: 'Phone view' }).click()
  await inside.getByRole('heading', { name: 'Command Centre' }).waitFor()
  assert.ok(await inside.getByRole('navigation', { name: 'Main' }).last().isVisible(), 'the bottom bar shows')
  assert.equal(await inside.getByRole('link', { name: 'Phone view' }).isVisible(), false, 'no phone view inside the phone view')
  await inside.getByRole('button', { name: 'Light mode' }).filter({ visible: true }).click()
  await f.waitForFunction(() => document.documentElement.className === 'light')
  await inside.getByRole('link', { name: 'Add rejection' }).first().click()
  await inside.getByRole('heading', { name: 'Add rejection' }).waitFor()
  await shot(f, 'phone-add', false)
  await f.getByRole('link', { name: 'Full screen' }).click()
  await f.getByRole('heading', { name: 'Command Centre' }).waitFor()
  await f.setViewportSize({ width: 390, height: 844 })
  await f.goto(`${base}/mobile`)
  await f.getByRole('heading', { name: 'Command Centre' }).waitFor()
  assert.equal(await f.locator('iframe').count(), 0, 'on a phone the app itself opens')
  step('phone view on a computer, Google sign-in from it, and the app itself on a phone')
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
