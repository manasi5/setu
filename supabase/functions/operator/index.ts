// Public endpoint behind an operator's link. It has no login, so it does exactly two things.
import { checkAnswer, transcribe } from '../_shared/agent.ts'
import { admin, type DB, logEvent, must, Problem, sameText, serve, sign } from '../_shared/http.ts'
import { FOLLOW_UP } from '../_shared/rules.ts'

const TYPES: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/aac': 'aac', 'audio/wav': 'wav',
}
const ENDED = 'ended'

interface Row { id: string; parent_id: string | null; text_en: string; text_hi: string | null; text_mr: string | null; position: number; answered: boolean }
const shown = (q: Row) => ({ id: q.id, answered: q.answered, en: q.text_en, hi: q.text_hi || q.text_en, mr: q.text_mr || q.text_en })

async function loadInvite(db: DB, link: unknown) {
  const [id, mac] = String(link ?? '').split('.')
  if (!/^[0-9a-f-]{36}$/.test(id) || !mac || !sameText(mac, await sign(id))) throw new Problem(ENDED, 404)
  const inv = must(await db.from('invites')
    .select('*, operators(name, language), orgs:cases(orgs(name, allow_shared_ai)), cases(part_name, lot_number, status, is_sample, created_by, created_at)')
    .eq('id', id).maybeSingle())
  if (!inv || inv.revoked_at || new Date(inv.expires_at) < new Date() || inv.cases.status === 'approved') throw new Problem(ENDED, 410)
  return inv
}

async function questionsFor(db: DB, caseId: string, inviteId: string): Promise<Row[]> {
  const [qs, ev] = await Promise.all([
    db.from('questions').select('id, parent_id, text_en, text_hi, text_mr, position, created_at').eq('case_id', caseId).order('position').order('created_at').then(must),
    db.from('evidence').select('question_id').eq('invite_id', inviteId).then(must),
  ])
  const mine = new Set(ev.map((e: { question_id: string }) => e.question_id))
  // Follow-ups belong to the person whose answer caused them.
  return qs.filter((q: Row) => !q.parent_id || mine.has(q.parent_id)).map((q: Row) => ({ ...q, answered: mine.has(q.id) }))
}

serve(async (req) => {
  const db = admin()
  const form = await req.formData().catch(() => { throw new Problem('Bad request') })
  const inv = await loadInvite(db, form.get('link'))
  const org = inv.orgs.orgs
  const lang = ['en', 'hi', 'mr'].includes(String(form.get('language'))) ? String(form.get('language')) : inv.operators.language
  const log = (name: string, props = {}) => logEvent(db, {
    name, org_id: inv.org_id, user_id: inv.cases.created_by, case_id: inv.case_id, props: { is_sample: inv.cases.is_sample, ...props },
  })

  if (form.get('action') === 'open') {
    if (!inv.opened_at) {
      await db.from('invites').update({ opened_at: new Date().toISOString() }).eq('id', inv.id)
      await log('operator_link_opened')
    }
    const qs = await questionsFor(db, inv.case_id, inv.id)
    return {
      workshop: org.name, name: inv.operators.name, language: inv.operators.language,
      part: inv.cases.part_name, lot: inv.cases.lot_number,
      questions: qs.map(shown),
    }
  }

  // --- answer ---
  const kind = String(form.get('kind'))
  if (!['voice', 'photo', 'text', 'unknown'].includes(kind)) throw new Problem('Bad request')
  const before = await questionsFor(db, inv.case_id, inv.id)
  const q = before.find((x) => x.id === form.get('question_id'))
  if (!q) throw new Problem('Bad request')
  const { count } = await db.from('evidence').select('id', { count: 'exact', head: true }).eq('invite_id', inv.id)
  if ((count ?? 0) >= 40) throw new Problem('Too many answers from this link', 429)

  let words = String(form.get('text') ?? '').trim().slice(0, 2000)
  let path: string | null = null, mime: string | null = null
  const ai = { db, orgId: inv.org_id, allowShared: inv.cases.is_sample || org.allow_shared_ai }

  if (kind === 'voice' || kind === 'photo') {
    const file = form.get('file')
    if (!(file instanceof File) || !file.size || file.size > 10_485_760) throw new Problem('The file is missing or larger than 10 MB', 413)
    mime = file.type.split(';')[0]
    if (!TYPES[mime] || mime.startsWith('image/') !== (kind === 'photo')) throw new Problem('This type of file is not supported', 415)
    const bytes = new Uint8Array(await file.arrayBuffer())
    path = `${inv.org_id}/${inv.case_id}/${crypto.randomUUID()}.${TYPES[mime]}`
    must(await db.storage.from('case-files').upload(path, bytes, { contentType: mime }))
    if (kind === 'voice') words = (await transcribe(ai, { mime, bytes })) ?? ''
  } else if (kind === 'text' && !words) throw new Problem('Bad request')

  const checked = words ? await checkAnswer(ai, q.text_en, words, lang) : null
  // null means a person has to judge: a photo, or a voice note that could not be written down.
  const clear = kind === 'unknown' ? false : checked ? checked.clear : null
  must(await db.from('evidence').insert({
    org_id: inv.org_id, case_id: inv.case_id, question_id: q.id, invite_id: inv.id, kind, path, mime,
    text_original: words || null, text_en: checked?.text_en ?? null, clear,
  }))
  must(await db.from('questions').update({ status: clear === false ? 'unclear' : 'answered' }).eq('id', q.id))

  // One follow-up per question, then stop: the reply will say "not confirmed" instead.
  const asked = before.some((x) => x.parent_id === q.id)
  if (clear === false && kind !== 'unknown' && !q.parent_id && !asked) {
    const f = checked?.follow ?? FOLLOW_UP
    must(await db.from('questions').insert({
      org_id: inv.org_id, case_id: inv.case_id, parent_id: q.id, topic: 'other',
      text_en: f.en, text_hi: f.hi, text_mr: f.mr, position: q.position,
    }))
  } else if (clear === false) await log('marked_not_confirmed')
  if (clear && q.parent_id) {
    must(await db.from('questions').update({ status: 'answered' }).eq('id', q.parent_id))
    await log('gap_closed')
  }

  const after = await questionsFor(db, inv.case_id, inv.id)
  const done = after.every((x) => x.answered)
  if (done && !inv.answered_at) {
    await db.from('invites').update({ answered_at: new Date().toISOString() }).eq('id', inv.id)
    await log('response_received', { answers: after.length, minutes: Math.round((Date.now() - +new Date(inv.created_at)) / 60000) })
  }
  return { done, questions: after.map(shown) }
})
