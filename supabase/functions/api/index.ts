import { decodeBase64 } from 'jsr:@std/encoding@1/base64'
import { extractDetails, planQuestions, translateQuestion, writeDraft } from '../_shared/agent.ts'
import { type AiContext, type Media, providersReady } from '../_shared/ai.ts'
import { admin, asUser, type DB, logEvent, must, Problem, serve, sign } from '../_shared/http.ts'
import { BASE_QUESTIONS, type Details, type Fact, FIELDS, problemStatement } from '../_shared/rules.ts'
import { SAMPLE, sampleInProgress } from '../_shared/sample.ts'

interface Asked { id: string; topic: string; text_en: string }
interface Answer { id: string; question_id: string; kind: string; text_en: string | null; text_original: string | null; review: string }
interface Ctx { db: DB; me: DB; userId: string; body: Record<string, unknown> }
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const uuid = (v: unknown) => {
  if (typeof v !== 'string' || !/^[0-9a-f-]{36}$/i.test(v)) throw new Problem('That link or id is not valid')
  return v
}

// Reads go through `me`, so a case from another workshop is simply not found.
async function loadCase(c: Ctx) {
  const row = must(await c.me.from('cases').select('*, orgs(allow_shared_ai)').eq('id', uuid(c.body.case_id)).maybeSingle())
  if (!row) throw new Problem('Rejection not found', 404)
  const ai: AiContext = { db: c.db, orgId: row.org_id, allowShared: row.is_sample || row.orgs.allow_shared_ai }
  return { row, ai }
}
const detailsOf = (row: Record<string, unknown>): Details => Object.fromEntries(FIELDS.map((f) => [f, row[f]])) as Details
const log = (c: Ctx, row: { org_id: string; id: string; is_sample: boolean }, name: string, props = {}) =>
  logEvent(c.db, { name, org_id: row.org_id, user_id: c.userId, case_id: row.id, props: { is_sample: row.is_sample, ...props } })

const actions: Record<string, (c: Ctx) => Promise<unknown>> = {
  async sample(c) {
    const m = must(await c.me.from('memberships').select('org_id').eq('user_id', c.userId).limit(1).maybeSingle())
    if (!m) throw new Problem('Add your workshop first')
    const org_id = m.org_id
    const have = must(await c.db.from('cases').select('id').eq('org_id', org_id).eq('is_sample', true).order('created_at', { ascending: false }).limit(1).maybeSingle())
    if (have) return { case_id: have.id }
    const customer = must(await c.db.from('customers').insert({ org_id, name: SAMPLE.customer, is_sample: true }).select('id').single())
    // A second lot, part-way through, so the investigation can be seen without waiting for an operator.
    const { details, answers } = sampleInProgress(new Date())
    const begun = must(await c.db.from('cases').insert({ ...details, org_id, customer_id: customer.id, created_by: c.userId, is_sample: true }).select('id').single())
    const asked: { id: string; topic: string }[] = must(await c.db.from('questions').insert(BASE_QUESTIONS.map((q, i) => ({
      org_id, case_id: begun.id, topic: q.topic, text_en: q.en, text_hi: q.hi, text_mr: q.mr, position: i,
      status: answers.some((a) => a.topic === q.topic) ? 'answered' : 'open', created_at: details.created_at,
    }))).select('id, topic'))
    must(await c.db.from('evidence').insert(answers.map(({ topic, ...a }) => ({
      ...a, org_id, case_id: begun.id, question_id: asked.find((q) => q.topic === topic)!.id, kind: 'text', text_original: a.text_en, clear: true,
    }))))
    const row = must(await c.db.from('cases').insert({
      org_id, customer_id: customer.id, created_by: c.userId, source_text: SAMPLE.notice, is_sample: true,
    }).select('id').single())
    await log(c, { id: row.id, org_id, is_sample: true }, 'customer_added')
    return { case_id: row.id }
  },

  async extract(c) {
    const { row, ai } = await loadCase(c)
    if (row.status !== 'details') throw new Problem('These details are already checked')
    const images: Media[] = (Array.isArray(c.body.images) ? c.body.images : []).slice(0, 4).map((i) => {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(i))
      if (!m || m[2].length > 6_000_000) throw new Problem('That picture could not be read. Try a JPG or PNG under 4 MB')
      return { mime: m[1], bytes: decodeBase64(m[2]) }
    })
    const r = await extractDetails(ai, row.source_text ?? '', images)
    must(await c.db.from('cases').update({
      ...r.details, unclear_fields: r.unclear, extracted_by: r.by, source_text: r.source || row.source_text,
    }).eq('id', row.id))
    await log(c, row, 'rejection_uploaded', { by_ai: r.by !== 'rules', unclear: r.unclear.length })
    return { by: r.by, unclear: r.unclear }
  },

  // Details checked by a person -> list what is missing.
  async plan(c) {
    const { row, ai } = await loadCase(c)
    if (!row.defect) throw new Problem('Add the defect first. The questions depend on it')
    const existing = must(await c.db.from('questions').select('id').eq('case_id', row.id).limit(1))
    if (!existing.length) {
      const p = await planQuestions(ai, detailsOf(row), row.source_text ?? '')
      must(await c.db.from('questions').insert(p.questions.map((q, i) => ({
        org_id: row.org_id, case_id: row.id, topic: q.topic, text_en: q.en, text_hi: q.hi, text_mr: q.mr, position: i,
      }))))
    }
    if (row.status === 'details') must(await c.db.from('cases').update({ status: 'collecting', unclear_fields: [] }).eq('id', row.id))
    return { ok: true }
  },

  async save_question(c) {
    const { row, ai } = await loadCase(c)
    const en = text(c.body.text, 400)
    if (en.length < 3) throw new Problem('Write the question first')
    const t = await translateQuestion(ai, en)
    const values = { text_en: en, text_hi: t.hi, text_mr: t.mr }
    if (c.body.question_id) {
      must(await c.db.from('questions').update(values).eq('id', uuid(c.body.question_id)).eq('case_id', row.id).eq('status', 'open'))
    } else {
      must(await c.db.from('questions').insert({ ...values, org_id: row.org_id, case_id: row.id, position: 50 }))
    }
    return { translated: !!t.hi }
  },

  async invite(c) {
    const { row } = await loadCase(c)
    if (row.status === 'details' || row.status === 'approved') throw new Problem('This rejection is not collecting answers')
    const op = must(await c.me.from('operators').select('id').eq('id', uuid(c.body.operator_id)).eq('org_id', row.org_id).maybeSingle())
    if (!op) throw new Problem('Person not found', 404)
    // A new link replaces the old one for the same person.
    must(await c.db.from('invites').update({ revoked_at: new Date().toISOString() })
      .eq('case_id', row.id).eq('operator_id', op.id).is('revoked_at', null))
    const inv = must(await c.db.from('invites').insert({ org_id: row.org_id, case_id: row.id, operator_id: op.id }).select('id').single())
    must(await c.db.from('cases').update({ status: 'collecting' }).eq('id', row.id))
    await log(c, row, 'operator_invited')
    return { link: `${inv.id}.${await sign(inv.id)}` }
  },

  // The link for sharing again. With remind: true it also counts as one of the two reminders.
  async link(c) {
    const inv = must(await c.me.from('invites').select('id, reminder_count, revoked_at, expires_at').eq('id', uuid(c.body.invite_id)).maybeSingle())
    if (!inv || inv.revoked_at || new Date(inv.expires_at) < new Date()) throw new Problem('This link has ended. Make a new one')
    if (c.body.remind === true && inv.reminder_count < 2) {
      must(await c.db.from('invites').update({
        reminder_count: inv.reminder_count + 1, next_reminder_at: new Date(Date.now() + 4 * 3600_000).toISOString(),
      }).eq('id', inv.id))
    }
    return { link: `${inv.id}.${await sign(inv.id)}` }
  },

  async revoke(c) {
    const inv = must(await c.me.from('invites').select('id').eq('id', uuid(c.body.invite_id)).maybeSingle())
    if (!inv) throw new Problem('Link not found', 404)
    must(await c.db.from('invites').update({ revoked_at: new Date().toISOString() }).eq('id', inv.id))
    return { ok: true }
  },

  async draft(c) {
    const { row, ai } = await loadCase(c)
    if (row.status === 'approved') throw new Problem('This reply is already approved')
    const [questions, evidence, operators]: [Asked[], Answer[], { name: string }[]] = await Promise.all([
      c.db.from('questions').select('id, topic, text_en, status').eq('case_id', row.id).then(must),
      c.db.from('evidence').select('id, question_id, kind, text_en, text_original, review').eq('case_id', row.id).then(must),
      c.db.from('operators').select('name').eq('org_id', row.org_id).then(must),
    ])
    const facts: Fact[] = evidence.flatMap((e) => {
      const said = e.text_en ?? e.text_original
      const q = questions.find((x) => x.id === e.question_id)
      return e.review === 'accepted' && said && e.kind !== 'unknown'
        ? [{ id: e.id, topic: q?.topic ?? 'other', question: q?.text_en ?? '', text: said, kind: e.kind }]
        : []
    })
    const answered = new Set(evidence.filter((e) => e.review === 'accepted' && e.kind !== 'unknown').map((e) => e.question_id))
    const open = questions.filter((q) => !answered.has(q.id)).map((q) => q.text_en)
    const d = await writeDraft(ai, detailsOf(row), facts, open, operators.map((o) => o.name))
    const reply = must(await c.db.from('replies').insert({
      org_id: row.org_id, case_id: row.id, statements: [problemStatement(detailsOf(row)), ...d.statements], generated_by: d.by,
    }).select('id').single())
    must(await c.db.from('cases').update({ status: 'review' }).eq('id', row.id))
    const unsure = d.statements.filter((s) => s.status === 'not_confirmed').length
    await log(c, row, 'draft_generated', { by_ai: d.by !== 'rules', not_confirmed: unsure })
    return { reply_id: reply.id }
  },

  async delete_case(c) {
    const { row } = await loadCase(c)
    const [files, notes] = await Promise.all([
      c.db.from('case_files').select('path').eq('case_id', row.id).then(must),
      c.db.from('evidence').select('path').eq('case_id', row.id).not('path', 'is', null).then(must),
    ])
    const paths = [...files, ...notes].map((f) => f.path as string)
    if (paths.length) must(await c.db.storage.from('case-files').remove(paths))
    must(await c.db.from('cases').delete().eq('id', row.id))
    return { ok: true }
  },

  ai_status: () => Promise.resolve({ providers: providersReady() }),
}

serve(async (req) => {
  const auth = req.headers.get('Authorization') ?? ''
  const me = asUser(auth)
  const { data } = await me.auth.getUser(auth.replace(/^Bearer /, ''))
  if (!data.user) throw new Problem('Your session has ended. Sign in again', 401)
  const body = await req.json().catch(() => ({}))
  const run = Object.hasOwn(actions, body.action) ? actions[body.action] : null
  if (!run) throw new Problem('Unknown request', 404)
  return run({ db: admin(), me, userId: data.user.id, body })
})
