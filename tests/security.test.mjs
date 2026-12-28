import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { boot, operator, person } from './helpers.mjs'

let s, a, b, theCase, customer, worker, link
before(async () => {
  s = await boot(56100, 'security')
  ;[a, b] = await Promise.all([person(s, 'a@test.local'), person(s, 'b@test.local')])
  theCase = (await a.call('sample')).case_id
  customer = (await a.db.from('customers').select('id').single()).data.id
  await a.call('extract', { case_id: theCase })
  await a.call('plan', { case_id: theCase })
  worker = (await a.db.from('operators').insert({ org_id: a.org, name: 'Ravi', language: 'hi' }).select('id').single()).data.id
  link = (await a.call('invite', { case_id: theCase, operator_id: worker })).link
})
after(() => s?.stop())

const TABLES = ['orgs', 'memberships', 'customers', 'operators', 'cases', 'questions', 'invites', 'ai_usage', 'events', 'evidence', 'replies', 'promises', 'case_files']

test('another workshop sees none of the data', async () => {
  for (const t of TABLES) {
    const { data, error } = await b.db.from(t).select('*')
    assert.equal(error, null, t)
    assert.ok(data.every((r) => (t === 'orgs' ? r.id : r.org_id) === b.org), t)
  }
  assert.ok((await a.db.from('questions').select('id')).data.length >= 3)
})

test('someone who is not signed in can read nothing', async () => {
  const anon = createClient(s.url, s.anonKey)
  for (const t of TABLES) assert.ok((await anon.from(t).select('*')).error, t)
  assert.equal((await fetch(`${s.url}/functions/v1/api`, { method: 'POST', headers: { apikey: s.anonKey }, body: '{"action":"ai_status"}' })).status, 401)
})

test('another workshop cannot act on the case', async () => {
  for (const action of ['extract', 'plan', 'draft', 'delete_case', 'save_question']) {
    assert.equal((await b.call(action, { case_id: theCase, text: 'hello there' })).status, 404, action)
  }
  assert.ok((await b.db.from('cases').insert({ org_id: b.org, customer_id: customer })).error, 'customer from another workshop')
  assert.ok((await b.db.from('customers').insert({ org_id: a.org, name: 'x' })).error)
  assert.ok((await b.db.from('case_files').insert({ org_id: b.org, case_id: theCase, path: 'x', name: 'x', mime: 'x', size: 1 })).error)
})

test('files are private to the workshop', async () => {
  const path = `${a.org}/${theCase}/note.txt`
  assert.equal((await a.db.storage.from('case-files').upload(path, new Blob(['x']))).error, null)
  assert.ok((await b.db.storage.from('case-files').upload(`${a.org}/${theCase}/evil.txt`, new Blob(['x']))).error)
  assert.ok((await b.db.storage.from('case-files').createSignedUrl(path, 60)).error)
  assert.equal((await a.db.storage.from('case-files').createSignedUrl(path, 60)).error, null)
})

test('the browser cannot set approval, status or evidence by itself', async () => {
  assert.ok((await a.db.from('cases').update({ status: 'approved' }).eq('id', theCase)).error)
  assert.ok((await a.db.from('replies').insert({ org_id: a.org, case_id: theCase, generated_by: 'me' })).error)
  assert.ok((await a.db.from('evidence').insert({ org_id: a.org, case_id: theCase, kind: 'text', text_en: 'made up' })).error)
  assert.ok((await a.db.from('invites').insert({ org_id: a.org, case_id: theCase, operator_id: worker })).error)
})

test('operator links: forged, replaced, revoked and expired links all stop working', async () => {
  assert.equal((await operator(s, link)).status, 200)
  const [id, mac] = link.split('.')
  assert.equal((await operator(s, `${id}.${mac.slice(0, -2)}AA`)).status, 404)
  assert.equal((await operator(s, id)).status, 404)
  const second = (await a.call('invite', { case_id: theCase, operator_id: worker })).link
  assert.equal((await operator(s, link)).status, 410, 'old link after a new one is made')
  await s.sql.query(`update invites set expires_at = now() - interval '1 minute' where id = $1`, [second.split('.')[0]])
  assert.equal((await operator(s, second)).status, 410, 'expired')
  link = (await a.call('invite', { case_id: theCase, operator_id: worker })).link
  assert.notEqual((await b.call('revoke', { invite_id: link.split('.')[0] })).status, 200)
  await a.call('revoke', { invite_id: link.split('.')[0] })
  assert.equal((await operator(s, link)).status, 410, 'revoked')
})

test('an operator sees only what they need', async () => {
  link = (await a.call('invite', { case_id: theCase, operator_id: worker })).link
  const view = await operator(s, link)
  assert.deepEqual(Object.keys(view).sort(), ['language', 'lot', 'name', 'part', 'questions', 'status', 'workshop'])
  assert.ok(!JSON.stringify(view).includes('Sample customer'))
})

test('operator uploads: wrong type is refused', async () => {
  const q = (await operator(s, link)).questions[0].id
  const send = (file, kind) => operator(s, link, { action: 'answer', question_id: q, kind, file })
  assert.equal((await send(new File(['<script>'], 'x.html', { type: 'text/html' }), 'photo')).status, 415)
  assert.equal((await send(new File(['x'], 'x.jpg', { type: 'image/jpeg' }), 'voice')).status, 415)
})

test('one person gets one workshop, even on a double click', async () => {
  const [x, y] = await Promise.all([1, 2].map(() => a.db.rpc('create_org', { org_name: 'Again', person_name: 'A' })))
  assert.deepEqual([x.data, y.data], [a.org, a.org])
})
