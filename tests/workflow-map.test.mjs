import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pathsOf, STAGES, stageOf } from '../src/lib/workflow.ts'

const soon = new Date(Date.now() + 86_400_000).toISOString(), past = new Date(Date.now() - 86_400_000).toISOString()
const invite = (v) => ({ expires_at: soon, revoked_at: null, answered_at: null, ...v })
const at = (status, invites = [], promises = []) => stageOf({ id: 'c', status }, invites, promises)

test('a rejection moves through the workflow as its records change', () => {
  assert.equal(at('details'), 'received')
  assert.equal(at('collecting'), 'investigation')
  assert.equal(at('collecting', [invite()]), 'investigation')
  assert.equal(at('collecting', [invite({ answered_at: past }), invite()]), 'investigation', 'one person has still to answer')
  assert.equal(at('collecting', [invite({ answered_at: past })]), 'evidence')
  assert.equal(at('collecting', [invite({ answered_at: past, expires_at: past })]), 'investigation', 'as the lists say: choose who to ask')
  assert.equal(at('review'), 'reply')
})
test('after the reply it is a follow-up until its own promise is kept', () => {
  assert.equal(at('approved', [], [{ case_id: 'c', done_at: null }]), 'follow')
  assert.equal(at('approved', [], [{ case_id: 'c', done_at: past }]), 'closed')
  assert.equal(at('approved', [], [{ case_id: 'other', done_at: null }]), 'closed')
  assert.equal(new Set(STAGES.map((s) => s.id)).size, 6)
})

test('the diagram follows saved answers only, open rejections first', () => {
  const q = (topic, status = 'answered', parent_id = null) => ({ topic, status, parent_id })
  const c = (id, status, questions, more) => ({ id, status, questions, invites: [], reply_due: null, approved_at: null, ...more })
  const paths = pathsOf([{ id: 'a', promises: [], cases: [
    c('done', 'approved', [q('tool'), q('tool'), q('odd')], { approved_at: past }),
    c('new', 'details', []),
    c('due', 'collecting', [q('check'), q('shift', 'unclear'), q('other', 'answered', 'x')], { reply_due: '2026-12-30' }),
  ] }])
  assert.deepEqual(paths.map((p) => [p.c.id, p.topics, p.stage]), [['due', ['check'], 'investigation'], ['new', ['none'], 'received'], ['done', ['tool', 'other'], 'closed']])
})
