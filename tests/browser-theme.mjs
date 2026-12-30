// Dark and light, every page and rejection step at phone, tablet and computer widths, and how an emailed rejection is filed.
import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { boot } from './helpers.mjs'

const shots = process.env.SHOTS
const s = await boot(56600, 'theme')
process.env.VITE_SUPABASE_URL = s.url
process.env.VITE_SUPABASE_ANON_KEY = s.anonKey
const { createServer } = await import('vite')
const vite = await createServer({ root: path.resolve(import.meta.dirname, '..'), cacheDir: '.local/vite-theme', server: { port: 56610 }, logLevel: 'error' })
await vite.listen()
const base = 'http://localhost:56610'
const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
const problems = []
const watch = (page) => {
  page.setDefaultTimeout(9000)
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/status of 500/.test(m.text()) && problems.push(m.text()))
  return page
}
const p = watch(await context.newPage())
const step = (t) => console.log('ok', t)
const shot = async (page, name) => { if (shots) { await page.waitForTimeout(250); await page.screenshot({ path: `${shots}/${name}.png` }) } }
const themeOf = (page) => page.evaluate(() => [document.documentElement.className, getComputedStyle(document.body).backgroundColor].join(' '))
const DARK = 'dark rgb(14, 22, 29)', LIGHT = 'light rgb(245, 248, 249)'
const toggle = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true })
const one = async (sql) => (await s.sql.query(sql)).rows[0]

/** Text that is hard to read: contrast under 4.5 against the solid colours behind it. Disabled controls and text on a photograph are left out. */
const faint = (page) => page.evaluate(() => {
  const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgba = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1)
  const light = (c) => [0.2126, 0.7152, 0.0722].reduce((n, k, i) => { const v = c[i] / 255; return n + k * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) }, 0)
  const bad = new Set()
  for (const e of document.querySelectorAll('body *')) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    if (e.closest(':disabled, [aria-hidden=true], .hero, .sr-only, script, style, [data-sonner-toaster]')) continue
    const layers = []
    for (let n = e; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3]) layers.push(c); if (c[3] === 1) break }
    const back = layers.reverse().reduce((b, c) => over(c, b), [255, 255, 255, 1])
    const a = light(over(rgba(getComputedStyle(e).color), back)), b = light(back), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    if (ratio < 4.5) bad.add(`${ratio.toFixed(2)} ${e.textContent.trim().slice(0, 40)}`)
  }
  return [...bad]
})

let failed
try {
  await p.goto(base)
  assert.equal(await themeOf(p), DARK, 'opens dark, as before')
  await toggle(p, 'Light mode').click()
  assert.equal(await themeOf(p), LIGHT)
  await p.reload()
  assert.equal(await themeOf(p), LIGHT, 'kept after a reload')
  await p.goto(`${base}/signup`)
  await p.getByLabel('Email').fill('owner@test.local')
  await p.getByLabel('Password', { exact: true }).fill('correct horse 1')
  await p.getByRole('button', { name: 'Create account' }).click()
  await p.getByLabel('Your name').fill('Asha Patil')
  await p.getByLabel('Workshop name').fill('Kaveri Precision')
  await p.getByRole('button', { name: 'Continue' }).click()
  await p.getByRole('button', { name: 'Try a sample' }).click()
  await p.getByRole('heading', { name: 'Flange, 6 hole, lot FL-2291' }).waitFor()
  await p.goto(`${base}/app/settings`)
  await p.getByRole('button', { name: 'Sign out' }).click()
  await p.getByRole('link', { name: 'Sign in' }).click()
  await p.getByLabel('Email').fill('owner@test.local')
  await p.getByLabel('Password', { exact: true }).fill('correct horse 1')
  await p.getByRole('button', { name: 'Sign in', exact: true }).click()
  await p.getByRole('heading', { name: 'Command Centre' }).waitFor()
  assert.equal(await themeOf(p), LIGHT, 'kept after signing out and in')
  const again = await browser.newContext({ storageState: await context.storageState() }) // the browser closed and opened again
  const later = watch(await again.newPage())
  await later.goto(`${base}/app`)
  await later.getByRole('heading', { name: 'Command Centre' }).waitFor()
  assert.equal(await themeOf(later), LIGHT, 'kept in the next session')
  await again.close()
  const tab = watch(await context.newPage())
  await tab.goto(`${base}/app`)
  await toggle(tab, 'Dark mode').click()
  await p.waitForFunction(() => document.documentElement.className === 'dark')
  await tab.close()
  step('theme: switches, and stays after a reload, signing in again, a new session and in other tabs')

  // From the customer's own page, with an email that never says what the defect is.
  const mail = 'Dear Sir,\nWe are sending back the lot received on Monday.\nPlease reply within two days.\nRegards, Nita Rao'
  await p.goto(`${base}/app/customers`)
  await p.getByRole('button', { name: 'Add customer' }).click()
  await p.getByRole('dialog').getByRole('textbox').first().fill('Orbit Drives')
  await p.getByRole('dialog').getByRole('button', { name: /Add|Save/ }).click()
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  await p.goto(`${base}/app/customers`)
  await p.getByRole('link', { name: /Orbit Drives/ }).click()
  const attach = async (text) => {
    await p.getByRole('link', { name: 'Add rejection' }).click()
    await p.locator('input[type=file]').setInputFiles({ name: 'email.txt', mimeType: 'text/plain', buffer: Buffer.from(text) })
  }
  await attach(mail)
  await p.getByRole('button', { name: 'Read the rejection' }).click()
  await p.getByRole('region', { name: 'Customer’s message' }).getByText('We are sending back the lot').waitFor()
  assert.equal(await p.getByLabel('Defect').inputValue(), '', 'the email is not the defect')
  await shot(p, 't-email')
  const filed = await one("select c.*, k.name customer, (select count(*)::int from cases where customer_id = k.id) n, (select count(*)::int from case_files where case_id = c.id) files from cases c join customers k on k.id = c.customer_id where k.name = 'Orbit Drives'")
  assert.deepEqual([filed.n, filed.files, filed.status, filed.defect, filed.source_text], [1, 1, 'details', null, mail])
  await p.goto(`${base}/app/rejections?view=workflow`)
  await p.getByRole('listitem', { name: 'Complaint received', exact: true }).getByText('Orbit Drives').waitFor()
  // A person says what the defect is, and the work goes on as before.
  await p.goto(`${base}/app/rejections/${filed.id}`)
  await p.getByLabel('Defect').fill('Burr on tooth')
  await p.getByRole('button', { name: 'Details are right' }).click()
  await p.getByText('Who ran this job?').waitFor()
  assert.deepEqual(Object.values(await one(`select status, defect from cases where id = '${filed.id}'`)), ['collecting', 'Burr on tooth'])
  step('an emailed rejection waits at Complaint received, with the email kept and Defect left empty')

  const count = async () => (await one("select count(*)::int n from cases c join customers k on k.id = c.customer_id where k.name = 'Orbit Drives'")).n
  await p.goto(`${base}/app/customers/${filed.customer_id}`)
  await attach('Part name: Gear\nDefect: Dent on face\n')
  await p.route('**/storage/v1/object/case-files/**', (r) => r.fulfill({ status: 500, json: { message: 'Upload failed' }, headers: { 'Access-Control-Allow-Origin': '*' } }))
  await p.getByRole('button', { name: 'Read the rejection' }).click()
  await p.getByText('Upload failed').waitFor()
  await p.unroute('**/storage/v1/object/case-files/**')
  await p.getByRole('button', { name: 'Read the rejection' }).dblclick()
  await p.getByRole('heading', { name: 'Gear' }).waitFor()
  assert.equal(await p.getByLabel('Defect').inputValue(), 'Dent on face', 'a defect the email names is still read')
  assert.equal(await count(), 2, 'trying again does not add it twice')
  step('no duplicate when an upload fails and is tried again')

  // Take the part-way sample to a reply, so every step has something to show.
  const { id } = await one("select id from cases where lot_number = 'BH-0863'")
  await p.goto(`${base}/app/rejections/${id}?step=answers`)
  await p.getByRole('button', { name: 'Accept' }).first().click()
  await p.getByRole('button', { name: 'Write the reply' }).click()
  await p.getByRole('button', { name: 'Approve reply' }).waitFor()
  const pages = {
    home: '/', command: '/app', customers: '/app/customers', customer: `/app/customers/${filed.customer_id}`, rejections: '/app/rejections', workflow: '/app/rejections?view=workflow', add: '/app/rejections/new',
    people: '/app/people', settings: '/app/settings', profile: '/app/profile', message: `/app/rejections/${id}?step=details`,
    ...Object.fromEntries(['investigation', 'questions', 'answers', 'reply'].map((x) => [x, `/app/rejections/${id}?step=${x}`])),
  }
  const wrong = []
  const look = async (theme, w, h) => {
    const m = watch(await (await browser.newContext({ storageState: await context.storageState(), viewport: { width: w, height: h }, hasTouch: w < 768 })).newPage())
    await m.addInitScript((t) => localStorage.setItem('setu-theme', t), theme)
    for (const [name, url] of Object.entries(pages)) {
      await m.goto(base + url)
      await m.getByRole('heading', { level: 1 }).waitFor()
      await m.waitForLoadState('networkidle')
      const at = `${name} ${theme} ${w}px`
      if (await themeOf(m) !== (theme === 'dark' ? DARK : LIGHT)) wrong.push(`${at}: wrong theme`)
      if (await m.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wrong.push(`${at}: scrolls sideways`)
      if (w >= 390) wrong.push(...(await faint(m)).map((t) => `${at}: faint, ${t}`))
      if (w !== 320) await shot(m, `t-${w}-${theme}-${name}`)
    }
    for (const sel of [390, 820].includes(w) ? [[`/app/rejections/${id}`, 'nav[aria-label=Steps]'], ['/app/rejections?view=workflow', '[aria-label="Workflow diagram"] > div']] : []) {
      await m.goto(base + sel[0])
      await m.locator(sel[1]).waitFor()
      if (await m.locator(sel[1]).evaluate((e) => e.scrollWidth > e.clientWidth + 1)) wrong.push(`${sel[1]} is cut off at ${w}px`)
    }
    await m.context().close()
  }
  await Promise.all([look('light', 390, 844), look('dark', 390, 844), look('light', 320, 640)])
  await Promise.all([look('light', 820, 1180), look('light', 1280, 860), look('dark', 1280, 860)])
  assert.deepEqual([...new Set(wrong)], [])
  step('every page and step in both themes: nothing cut off, nothing faint')
  assert.deepEqual(problems, [])
  step('no errors in the browser console')
} catch (e) {
  failed = e
  if (shots) await p.screenshot({ path: `${shots}/fail-theme.png` })
} finally {
  await browser.close(); await vite.close(); await s.stop()
}
if (failed) { console.error(failed.message, '\n', problems.join('\n')); process.exit(1) }
process.exit(0)
