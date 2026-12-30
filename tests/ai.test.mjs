// The AI router, against a stand-in that speaks each provider's format.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { boot, fakeAi, operator, person } from './helpers.mjs'

let s, ai, a, id, real
const field = (value, quote) => ({ value, quote })
const GOOD = {
  part_name: field('Flange, 6 hole', 'Flange, 6 hole'), part_number: field('AX-4471-B', 'AX-4471-B'), lot_number: field('FL-2291', 'FL-2291'),
  defect: field('Bore oversize', 'Bore diameter 42.08 mm'), qty_sent: field(2400, '2,400'), qty_rejected: field(7, 'seven pieces rejected'),
  rejected_on: field('2026-12-24', '24/12/2026'), reply_due: field('2026-12-30', 'within 5 working days'),
}
const calls = (task) => ai.seen.filter((x) => x.provider !== 'posthog' && (!task || x.prompt.includes(task)))
before(async () => {
  ai = await fakeAi()
  s = await boot(56300, 'ai', ai.env)
  a = await person(s, 'ai@test.local')
  id = (await a.call('sample')).case_id
  const c = (await a.db.from('customers').insert({ org_id: a.org, name: 'Real Co' }).select('id').single()).data.id
  real = (await a.db.from('cases').insert({ org_id: a.org, customer_id: c, source_text: 'Part name: Shaft\nDefect: Scratch' }).select('id').single()).data.id
})
after(async () => { await s?.stop(); ai?.close() })

test('falls back when a provider is out of quota, then leaves it alone', async () => {
  ai.on((r) => r.provider === 'groq' ? { status: 429, headers: { 'retry-after': '120' } } : { json: GOOD })
  const r = await a.call('extract', { case_id: id })
  assert.equal(r.by, 'gemini/gemini-3.5-flash-lite')
  assert.deepEqual(r.unclear, ['qty_rejected'], 'a quote that is not in the document is not trusted')
  ai.seen.length = 0
  await a.call('extract', { case_id: id })
  assert.deepEqual(calls().map((x) => x.provider), ['gemini'], 'groq is resting')
  const u = (await a.db.from('ai_usage').select('provider, ok, error, tokens_in').order('id')).data
  assert.deepEqual(u[0], { provider: 'groq', ok: false, error: 'quota', tokens_in: null })
  assert.equal(u[1].tokens_in, 10)
})

test('a real case never goes to a provider that may learn from it, until the owner allows it', async () => {
  ai.seen.length = 0
  ai.on(() => ({ json: GOOD }))
  assert.equal((await a.call('extract', { case_id: real })).by, 'rules')
  assert.equal(calls().length, 0)
  await a.db.from('orgs').update({ allow_shared_ai: true }).eq('id', a.org)
  assert.match((await a.call('extract', { case_id: real })).by, /^gemini/)
})

test('an email is kept as the message, never as the defect, and labelled lines still fill what the AI leaves empty', async () => {
  const { customer_id } = (await a.db.from('cases').select('customer_id').eq('id', real).single()).data
  const read = async (source_text, json) => {
    const c = (await a.db.from('cases').insert({ org_id: a.org, customer_id, source_text }).select('id').single()).data.id
    ai.on(() => ({ json }))
    const r = await a.call('extract', { case_id: c })
    return { ...r, ...(await a.db.from('cases').select('*').eq('id', c).single()).data }
  }
  const note = await read('10 pieces came back, hole is too big', {})
  assert.equal(note.defect, null, 'the email is not the defect')
  assert.equal(note.source_text, '10 pieces came back, hole is too big', 'the email is kept')
  assert.equal(note.status, 'details', 'it waits at Complaint received')
  assert.ok(note.unclear.includes('defect'))
  const mail = 'Dear Sir,\nWe are returning lot L-9.\nPlease reply soon.\nRegards, Nita'
  const copied = await read(mail, { defect: { value: mail, quote: mail } })
  assert.equal(copied.defect, null, 'an AI that copies the whole email is not believed either')
  assert.ok(copied.unclear.includes('defect'))
  const labelled = await read('Part name: Gear\nDefect: Burr on tooth', {})
  assert.deepEqual([labelled.part_name, labelled.defect], ['Gear', 'Burr on tooth'])
  const flat = await read('5 gears rejected for burr on tooth', { part_name: 'gears', defect: 'burr on tooth', qty_rejected: 5, lot_number: 'L-9' })
  assert.deepEqual([flat.part_name, flat.defect, flat.qty_rejected], ['gears', 'burr on tooth', 5])
  assert.ok(flat.unclear.includes('lot_number') && !flat.unclear.includes('defect'), 'a value that is not in the note is still marked')
})

test('a PDF with its details in a table is read too', async () => {
  const { customer_id } = (await a.db.from('cases').select('customer_id').eq('id', real).single()).data
  ai.on(() => ({ status: 500 })) // no AI answers, so only the plain rules read it
  const read = async (source_text) => {
    const c = (await a.db.from('cases').insert({ org_id: a.org, customer_id, source_text }).select('id').single()).data.id
    await a.call('extract', { case_id: c })
    return (await a.db.from('cases').select('*').eq('id', c).single()).data
  }
  const c = await read(`REJECTION ID STATUS
REJ-2026-00842 REJECTED
1. Rejection Details
Field Details
Product Industrial Steel Shaft
Part number SS-2045
Lot number LOT-SS-2026-184
Quantity received 1,000 units
Quantity rejected 275 units
Inspection date 28 December 2026
2. Reason for Rejection
The received steel shafts failed dimensional inspection. The specified diameter was 25.00 mm ± 0.05 mm, while
recorded measurements ranged between 25.12 mm and 25.18 mm.
3. Evidence Available
Defect photographs Available`)
  assert.deepEqual([c.part_name, c.part_number, c.lot_number, c.qty_sent, c.qty_rejected, c.rejected_on],
    ['Industrial Steel Shaft', 'SS-2045', 'LOT-SS-2026-184', 1000, 275, '2026-12-28'])
  assert.match(c.defect, /^The received steel shafts failed .* 25\.18 mm\.$/)
  assert.deepEqual(c.unclear_fields, ['reply_due'], 'the notice gives no reply date')
  const prose = await read(`Dear team,\nProduct quality was poor in the last lot and this must not happen again.\n${'Please look into it. '.repeat(20)}`)
  assert.deepEqual([prose.part_name, prose.lot_number, prose.defect], [null, null, null], 'ordinary sentences are not taken for a table')
})

test('broken AI output is dropped, and rules finish the job', async () => {
  ai.seen.length = 0
  ai.on(() => ({ json: 'Sure! Here are some questions' }))
  assert.equal((await a.call('plan', { case_id: id })).status, 200)
  assert.equal((await a.db.from('questions').select('id').eq('case_id', id)).data.length, 5)
  assert.ok(calls().filter((x) => x.provider === 'openrouter').every((x) => x.model.endsWith(':free')), 'free models only')
  assert.ok(calls().length >= 3)
})

test('an invented cause, number or source cannot be marked confirmed', async () => {
  const w = (await a.db.from('operators').insert({ org_id: a.org, name: 'Sunil', language: 'mr' }).select('id').single()).data.id
  const { link } = await a.call('invite', { case_id: id, operator_id: w })
  ai.on((r) => r.model?.startsWith('whisper') ? { json: { text: 'इन्सर्ट १९०० पीसनंतर बदलला' } } : { json: { text_en: 'The insert was changed after 1900 pieces', clear: true, follow_up: null } })
  const q = (await operator(s, link)).questions[0].id
  await operator(s, link, { action: 'answer', question_id: q, kind: 'voice', file: new File([new Uint8Array(40)], 'v.webm', { type: 'audio/webm' }) })
  const e = (await a.db.from('evidence').select('*').eq('case_id', id).single()).data
  assert.equal(e.text_en, 'The insert was changed after 1900 pieces')
  assert.match(e.text_original, /इन्सर्ट/)
  await a.db.from('evidence').update({ review: 'accepted' }).eq('id', e.id)
  ai.on(() => ({ json: { statements: [
    { section: 'containment', text: 'Sunil changed the insert after 1900 pieces.', evidence_ids: [e.id] },
    { section: 'cause', text: 'The insert wore out.', evidence_ids: [e.id] },
    { section: 'action', text: 'The insert will be changed every 500 pieces.', evidence_ids: [e.id] },
    { section: 'action', text: 'All operators were retrained.', evidence_ids: ['11111111-1111-1111-1111-111111111111'] },
  ] } }))
  const { reply_id } = await a.call('draft', { case_id: id })
  const st = (await a.db.from('replies').select('statements').eq('id', reply_id).single()).data.statements
  const status = (t) => st.find((x) => x.text.includes(t)).status
  assert.equal(status('the operator changed'), 'confirmed')
  assert.equal(status('wore out'), 'not_confirmed')
  assert.equal(status('500'), 'not_confirmed')
  assert.equal(status('retrained'), 'not_confirmed')
  assert.ok(!JSON.stringify(st).includes('Sunil'))
})

test('PostHog gets event names and safe properties only', async () => {
  const sent = ai.seen.filter((x) => x.provider === 'posthog').map((x) => JSON.parse(x.raw))
  assert.ok(sent.some((e) => e.event === 'draft_generated' && e.distinct_id === a.id))
  for (const secret of ['Flange', 'Sunil', '1900', 'Real Co', '@']) assert.ok(!JSON.stringify(sent).includes(secret), secret)
})

test('the daily limit stops AI calls, not the product', async () => {
  await s.sql.query(`insert into ai_usage (org_id, task, provider, model, ok) select $1, 'extract', 'groq', 'x', true from generate_series(1, 90)`, [a.org])
  ai.seen.length = 0
  assert.equal((await a.call('extract', { case_id: real })).by, 'rules')
  assert.equal(calls().length, 0)
})
