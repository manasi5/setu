// The whole journey with no AI key at all: rules only, ₹0.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { boot, operator, person } from './helpers.mjs'

let s, a, id, link
before(async () => { s = await boot(56200, 'workflow'); a = await person(s, 'owner@test.local') })
after(() => s?.stop())
const evidence = async () => (await a.db.from('evidence').select('*').eq('case_id', id).order('created_at')).data
const answer = (question_id, kind, extra = {}) => operator(s, link, { action: 'answer', question_id, kind, ...extra })

test('upload and extract: every detail in the notice is found', async () => {
  id = (await a.call('sample')).case_id
  assert.equal((await a.call('extract', { case_id: id })).by, 'rules')
  const c = (await a.db.from('cases').select('*').eq('id', id).single()).data
  assert.equal(c.part_name, 'Flange, 6 hole')
  assert.equal(c.part_number, 'AX-4471-B')
  assert.equal(c.lot_number, 'FL-2291')
  assert.match(c.defect, /42\.08 mm/)
  assert.equal(c.qty_sent, 2400)
  assert.equal(c.qty_rejected, 1)
  assert.equal(c.rejected_on, '2026-12-24')
  assert.equal(c.reply_due, '2026-12-30', '5 working days, Sunday skipped')
  assert.deepEqual(c.unclear_fields, [])
})

test('investigate: questions exist in three languages, and planning twice adds none', async () => {
  await Promise.all([a.call('plan', { case_id: id })])
  await a.call('plan', { case_id: id })
  const q = (await a.db.from('questions').select('*').eq('case_id', id)).data
  assert.equal(q.length, 5)
  assert.ok(q.every((x) => x.text_hi && x.text_mr))
})

test('collect: a vague answer gets exactly one follow-up', async () => {
  const w = (await a.db.from('operators').insert({ org_id: a.org, name: 'Ravi', language: 'hi' }).select('id').single()).data.id
  link = (await a.call('invite', { case_id: id, operator_id: w })).link
  let v = await operator(s, link)
  const [tool, check, setting, shift, held] = v.questions.map((q) => q.id)
  v = await answer(tool, 'text', { text: 'Ravi changed the insert after 1900 pieces', language: 'en' })
  assert.equal(v.questions.length, 5)
  v = await answer(check, 'text', { text: 'ऑपरेटर की गलती' })
  assert.equal(v.questions.length, 6, 'follow-up added')
  const follow = v.questions.find((q) => ![tool, check, setting, shift, held].includes(q.id))
  v = await answer(follow.id, 'text', { text: 'गलती हो गई' })
  assert.equal(v.questions.length, 6, 'no second follow-up')
  await answer(setting, 'photo', { file: new File([new Uint8Array(50)], 'p.jpg', { type: 'image/jpeg' }) })
  await answer(shift, 'voice', { file: new File([new Uint8Array(50)], 'v.webm', { type: 'audio/webm;codecs=opus' }) })
  v = await answer(held, 'text', { text: 'Yes, 480 pieces are kept aside', language: 'en' })
  assert.equal(v.done, true)
  const e = await evidence()
  assert.equal(e.find((x) => x.kind === 'photo').clear, null, 'a person must judge a photo')
  assert.equal(e.find((x) => x.kind === 'voice').clear, null, 'a person must listen to it')
  const f = (await a.db.from('questions').select('status').eq('id', follow.id).single()).data
  assert.equal(f.status, 'unclear')
})

test('reminders: two at most, then the owner is told to try someone else', async () => {
  const w = (await a.db.from('operators').insert({ org_id: a.org, name: 'Meena', language: 'mr' }).select('id').single()).data.id
  const invite_id = (await a.call('invite', { case_id: id, operator_id: w })).link.split('.')[0]
  for (let i = 0; i < 3; i++) await a.call('link', { invite_id, remind: true })
  const inv = (await a.db.from('invites').select('reminder_count, next_reminder_at').eq('id', invite_id).single()).data
  assert.equal(inv.reminder_count, 2)
  assert.ok(new Date(inv.next_reminder_at) > new Date())
  await a.call('revoke', { invite_id })
})

test('draft: uses accepted answers only, hides the name, never confirms a cause', async () => {
  const e = await evidence()
  const said = (t) => e.find((x) => x.text_en?.includes(t))
  await a.db.from('evidence').update({ review: 'accepted' }).in('id', [said('480').id, said('1900').id])
  const { reply_id } = await a.call('draft', { case_id: id })
  const st = (await a.db.from('replies').select('statements').eq('id', reply_id).single()).data.statements
  assert.deepEqual([...new Set(st.map((x) => x.section))], ['problem', 'containment', 'cause', 'action'])
  assert.ok(!JSON.stringify(st).includes('Ravi'))
  assert.match(st[0].text, /lot FL-2291: Bore diameter/)
  assert.equal(st.find((x) => x.section === 'containment').status, 'confirmed')
  assert.ok(st.filter((x) => x.section === 'cause').every((x) => x.status === 'not_confirmed'))
})

test('the database refuses a false "confirmed"', async () => {
  const r = (await a.db.from('replies').select('*').eq('case_id', id).single()).data
  const pending = (await evidence()).find((x) => x.review === 'pending')
  const fake = r.statements.map((x) => x.section === 'cause' ? { ...x, status: 'confirmed', evidence_ids: [pending.id] } : x)
  fake.push({ id: 'x', section: 'action', text: 'New gauge bought', evidence_ids: [], status: 'confirmed' })
  const accepted = (await evidence()).find((x) => x.review === 'accepted')
  fake.push({ id: 'y', section: 'action', text: 'We will check every piece', evidence_ids: [accepted.id], status: 'confirmed' })
  await a.db.from('replies').update({ statements: fake }).eq('id', r.id)
  const now = (await a.db.from('replies').select('statements').eq('id', r.id).single()).data.statements
  assert.ok(now.filter((x) => ['cause', 'action'].includes(x.section)).every((x) => x.status === 'not_confirmed'))
})

test('approve: only a member can, then the reply is locked', async () => {
  const other = await person(s, 'other@test.local')
  const r = (await a.db.from('replies').select('id, statements').eq('case_id', id).single()).data
  assert.ok((await other.db.rpc('approve_reply', { reply: r.id })).error)
  assert.equal((await a.db.rpc('approve_reply', { reply: r.id })).error, null)
  assert.ok((await a.db.from('replies').update({ statements: [] }).eq('id', r.id)).error)
  assert.ok((await a.db.from('evidence').update({ review: 'rejected' }).eq('case_id', id)).error)
  assert.equal((await operator(s, link)).status, 410, 'operator link closes')
})

test('evidence behind an approved reply cannot be deleted', async () => {
  const before = await evidence()
  const used = before.find((x) => x.review === 'accepted')
  assert.ok((await a.db.from('questions').delete().eq('id', used.question_id)).error, 'refused')
  assert.equal((await evidence()).length, before.length)
})

test('reopen: a second version leaves the approved one as it was', async () => {
  assert.equal((await a.db.rpc('reopen_case', { target: id })).error, null)
  const { reply_id } = await a.call('draft', { case_id: id })
  const all = (await a.db.from('replies').select('id, approved_at').eq('case_id', id).order('created_at')).data
  assert.equal(all.length, 2)
  assert.ok(all[0].approved_at && !all[1].approved_at)
  assert.equal((await a.db.rpc('approve_reply', { reply: reply_id })).error, null)
})

test('analytics: every funnel step is recorded, with no document text', async () => {
  await a.db.from('events').insert([{ name: 'reply_approved', user_id: a.id, org_id: a.org }])
  const { rows } = await s.sql.query('select * from metrics.funnel')
  assert.deepEqual(rows.map((r) => Number(r.people)), [2, 1, 1, 1, 1, 1, 1])
  assert.equal(Number(rows[2].people_real_cases), 0, 'sample cases are counted apart')
  const dump = JSON.stringify((await s.sql.query('select props from events')).rows)
  for (const secret of ['Flange', '42.08', 'Ravi', 'FL-2291']) assert.ok(!dump.includes(secret))
})

test('delete removes the case and its files', async () => {
  assert.equal((await a.call('delete_case', { case_id: id })).status, 200)
  assert.equal((await s.sql.query('select count(*)::int n from storage.objects')).rows[0].n, 0)
  assert.equal((await evidence()).length, 0)
})
