// What the investigation page may conclude from saved answers. No database needed.
import assert from 'node:assert/strict'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, x, sample
before(async () => {
  vite = await createServer({ root: path.resolve(import.meta.dirname, '..'), cacheDir: '.local/vite-investigate', server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
  x = await vite.ssrLoadModule('/src/lib/investigate.ts')
  sample = await vite.ssrLoadModule('/supabase/functions/_shared/sample.ts')
})
after(() => vite?.close())

const TOPICS = ['tool', 'check', 'setting', 'shift', 'containment']
const make = (answers, c = {}) => ({
  c: { status: 'collecting', defect: 'Bore 42.08 mm against 42.00 +0.05/-0.00 mm', part_number: 'A', lot_number: 'L', qty_sent: 9, qty_rejected: 1, rejected_on: '2026-12-24', reply_due: '2026-12-30', ...c },
  questions: TOPICS.map((topic) => ({ id: topic, parent_id: null, topic, text_en: `About ${topic}` })), invites: [], replies: [], people: [],
  evidence: answers.map(([topic, text_en, more]) => ({ id: topic, question_id: topic, invite_id: null, kind: 'text', text_en, clear: true, review: 'accepted', created_at: '2026-12-28', ...more })),
})

test('sizes and limits are read from the defect, or not at all', () => {
  assert.deepEqual(x.measured('Bore diameter 42.08 mm against 42.00 +0.05/-0.00 mm'), { value: 42.08, low: 42, high: 42.05, unit: 'mm', over: 0.03 })
  assert.equal(x.measured('Shaft 24.96 mm vs 25.00 ±0.02 mm').over, -0.02)
  assert.equal(x.measured('Runout 0.09 mm, limit 0.05 mm').over, 0.04)
  for (const t of [null, 'Dents on 3 pieces', 'Bore 42.03 mm against 42.00 +0.05/-0.00 mm']) assert.equal(x.measured(t), null)
})

test('an answer counts for or against a cause only when it says so', () => {
  for (const [signal, topic, text, want] of [
    ['tool', 'tool', 'Yes, the insert was changed after 410 pieces', true], ['tool', 'tool', 'No, it was not changed', false], ['tool', 'tool', 'No', false],
    ['tool', 'check', 'After changing the tool, I did not measure the first piece', true], ['tool', 'check', 'The shift was changing', null],
    ['check', 'check', 'I missed the check at 1900 pieces because the shift was changing', true], ['check', 'check', 'Every 50 pieces, no check was missed', false],
    ['check', 'check', 'Every 50 pieces', null], ['check', 'tool', 'I did not measure the first piece', true],
    ['setting', 'setting', 'The offset was not changed', false], ['setting', 'setting', 'Nobody changed the offset', false], ['setting', 'setting', 'I adjusted the offset at noon', true],
    ['shift', 'shift', 'Nothing unusual', false], ['shift', 'shift', 'There was a power cut', true], ['shift', 'shift', 'No power cut', false],
    ['tool', 'tool', 'I do not remember if the tool was changed', null],
  ]) assert.equal(x.says(signal, topic, text), want, `${signal}: ${text}`)
})

test('a missed check alone is never given as the reason the pieces went wrong', () => {
  const r = x.likely(make([['check', 'I missed the check']]))
  assert.equal(r.made.length, 0)
  assert.match(r.headline, /not known yet/)
})

test('rejected and unclear answers are not used', () => {
  assert.equal(x.likely(make([['tool', 'The tool was changed', { review: 'rejected' }]])).made.length, 0)
  assert.equal(x.likely(make([['tool', 'The tool was changed', { clear: false }]])).made.length, 0)
})

test('only a person can confirm: a cause is confirmed when the owner said so in the reply', () => {
  const d = make([['tool', 'The tool was changed']])
  const s = (status) => ({ ...d, replies: [{ statements: [{ section: 'cause', text: 'Tool change', status }] }] })
  assert.deepEqual(x.likely(s('not_confirmed')).confirmed, [])
  assert.deepEqual(x.likely(s('owner')).confirmed, ['Tool change'])
})

test('keeping the remaining pieces aside comes first, until someone says it is done', () => {
  assert.match(x.next(make([]))[0].text, /keep them aside/)
  assert.match(x.next(make([['containment', 'No, they are not kept aside']]))[0].text, /can be sent out/)
  assert.ok(!x.next(make([['containment', 'Yes, 85 pieces are kept aside']])).some((n) => /aside|sent out/.test(n.text)))
})

test('the part-finished sample has one open question and one answer to check', () => {
  const { details, answers } = sample.sampleInProgress(new Date('2026-12-29T10:00:00Z'))
  const d = make(answers.map((a) => [a.topic, a.text_en, { review: a.review }]), details)
  assert.equal(details.reply_due, '2027-01-01', '5 working days from Sunday 27 December')
  assert.deepEqual(x.gaps(d).map((g) => g.topic), ['shift', 'record'])
  const r = x.likely(d)
  assert.deepEqual([r.made.length, r.missed.length, r.ruledOut.length], [1, 1, 1])
  assert.match(r.note, /offset/)
  assert.equal(x.next(d)[0].text, 'Check 1 answer')
})
