// What Setu may call "confirmed", and what the final reply shows as its source. No database needed.
import assert from 'node:assert/strict'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, rules, reply, format
before(async () => {
  const root = path.resolve(import.meta.dirname, '..')
  vite = await createServer({ root, cacheDir: '.local/vite-trust', server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
  rules = await vite.ssrLoadModule('/supabase/functions/_shared/rules.ts')
  reply = await vite.ssrLoadModule('/src/lib/reply.ts')
  format = await vite.ssrLoadModule('/src/lib/format.ts')
})
after(() => vite?.close())

const fact = (text, question = 'After how many pieces did you check the size?', topic = 'check') => ({ id: 'e1', topic, question, text, kind: 'voice' })
const judge = (section, text, f) => rules.checkStatements([{ section, text, evidence_ids: ['e1'] }], [f], [])[0].status

test('a promise nobody made is never confirmed, even when it cites a real answer', () => {
  const said = fact('After changing the tool, I did not measure the first piece.')
  assert.equal(judge('action', 'The operator will measure the first piece after any tool change.', said), 'not_confirmed')
})

test('a claim the cited answer does not make is not confirmed', () => {
  const held = fact('Yes, 480 pieces are kept aside', 'Are more parts from this lot still in the shop?', 'containment')
  assert.equal(judge('containment', 'The rejected part has been isolated and sent for inspection.', held), 'not_confirmed')
  assert.equal(judge('containment', '480 pieces are kept aside.', held), 'confirmed')
})

test('"no" cannot back a "yes"', () => {
  const no = fact('No, the parts are not kept aside', 'Have the parts been kept aside?', 'containment')
  assert.equal(judge('containment', 'The parts are kept aside.', no), 'not_confirmed')
  assert.equal(judge('containment', 'The parts are not kept aside.', no), 'confirmed')
})

test('a cause the owner confirmed keeps its source in the final reply', () => {
  const statements = [
    { id: 's1', section: 'cause', text: 'The first piece was not measured.', evidence_ids: ['e1'], status: 'owner' },
    { id: 's2', section: 'cause', text: 'The insert may be worn.', evidence_ids: ['e2'], status: 'not_confirmed' },
  ]
  const evidence = [{ id: 'e1', kind: 'voice', review: 'accepted', created_at: '2026-12-28' }, { id: 'e2', kind: 'text', review: 'accepted', created_at: '2026-12-28' }]
  const built = reply.buildReply({ statements, approved_at: '2026-12-29' }, {}, evidence, 'Works')
  assert.match(built.sections[0].points[0], /not measured\. \[1\]$/)
  assert.equal(built.sources.length, 1)
  assert.match(built.sections[0].points[1], /\(Not confirmed yet\)$/)
})

test('numbers heard in a voice answer are flagged for a listen', () => {
  const e = (kind, text_en, text_original = null) => ({ kind, text_en, text_original })
  assert.equal(format.numbersToCheck?.(e('voice', 'The tool was changed at 10 a.m.')), true)
  assert.equal(format.numbersToCheck?.(e('voice', null, 'टूल १० बजे बदला')), true)
  assert.equal(format.numbersToCheck?.(e('voice', 'Changed at half past ten')), true)
  assert.equal(format.numbersToCheck?.(e('voice', 'I did not check it')), false)
  assert.equal(format.numbersToCheck?.(e('text', '480 pieces')), false)
})
