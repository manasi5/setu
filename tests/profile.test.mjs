import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { COMPARE, estimate, PLANS } from '../src/lib/plans.ts'
import { boot, person } from './helpers.mjs'

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
let s, a, b
before(async () => {
  s = await boot(56600, 'profile')
  ;[a, b] = await Promise.all([person(s, 'a@test.local'), person(s, 'b@test.local')])
})
after(() => s?.stop())
const mine = async (p) => (await p.db.from('memberships').select('full_name, photo, role').eq('user_id', p.id).single()).data
const change = (p, id, v) => p.db.from('memberships').update(v).eq('user_id', id).select('user_id')

test('a person changes and removes their own name and photo', async () => {
  assert.equal((await change(a, a.id, { full_name: 'Asha Patil', photo: PHOTO })).data.length, 1)
  assert.deepEqual(await mine(a), { full_name: 'Asha Patil', photo: PHOTO, role: 'owner' })
  await change(a, a.id, { photo: null })
  assert.equal((await mine(a)).photo, null)
})

test('nobody can change another person, not even in the same workshop', async () => {
  assert.equal((await change(b, a.id, { full_name: 'x' })).data.length, 0)
  await s.sql.query('insert into memberships (org_id, user_id, full_name) values ($1, $2, $3)', [a.org, b.id, 'Second person'])
  assert.equal((await change(b, a.id, { full_name: 'x' })).data.length, 0)
  assert.equal((await mine(a)).full_name, 'Asha Patil')
  await s.sql.query('delete from memberships where org_id = $1 and user_id = $2', [a.org, b.id])
})

test('role and workshop cannot be changed from the browser', async () => {
  assert.ok((await change(a, a.id, { role: 'quality' })).error)
  assert.ok((await change(a, a.id, { org_id: b.org })).error)
})

test('a photo must be a small JPEG', async () => {
  assert.ok((await change(a, a.id, { photo: 'https://example.com/x.jpg' })).error)
  assert.ok((await change(a, a.id, { photo: 'data:image/svg+xml;base64,AAAA' })).error)
  assert.ok((await change(a, a.id, { photo: PHOTO + 'A'.repeat(150000) })).error)
})

test('the cost estimate uses the smallest plan that fits', () => {
  assert.deepEqual(estimate(5), { plan: 'Basic', month: PLANS.basic.price, year: PLANS.basic.price * 12, each: 120 })
  assert.equal(estimate(6).plan, 'Premium')
  assert.equal(estimate(6).each, 250)
  assert.equal(COMPARE[0][1], `Up to ${PLANS.basic.limit}`)
})
