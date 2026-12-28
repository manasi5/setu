import { live, reminderDue } from './format'
import type { Case, Evidence, Invite, Person, Question, Reply } from './types'

// Fixed rules that sort saved answers into evidence, gaps, a likely cause and next steps.
// They never confirm a cause. When an answer cannot be read safely, it is shown but not used.

type StepName = 'details' | 'questions' | 'answers' | 'reply'
export interface Input { c: Case; questions: Question[]; evidence: Evidence[]; invites: Invite[]; replies: Reply[]; people: Person[] }

export interface Measure { value: number; low: number; high: number; unit: string; over: number }
/** Reads "42.08 mm against 42.00 +0.05/-0.00" or "0.09 mm, limit 0.05 mm". Null when the text says it any other way. */
export function measured(defect: string | null): Measure | null {
  const N = '(\\d+(?:\\.\\d+)?)', U = '\\s*(mm|µm)?'
  const s = defect ?? ''
  const tol = new RegExp(`${N}${U}[^\\d+±]*\\b(?:against|vs|versus|instead of|spec\\w*|required)\\b[^\\d]*${N}${U}\\s*(?:\\+\\s*${N}${U}\\s*/\\s*[-–]\\s*${N}|±\\s*${N})`, 'i').exec(s)
  const max = tol ? null : new RegExp(`${N}${U}[^\\d]*\\b(?:limit|max|maximum)\\b[^\\d]*${N}`, 'i').exec(s)
  let value: number, low: number, high: number
  if (tol) {
    const nominal = +tol[3]
    value = +tol[1]; high = nominal + +(tol[5] ?? tol[8]); low = nominal - +(tol[7] ?? tol[8])
  } else if (max) { value = +max[1]; low = 0; high = +max[3] } else return null
  const round = (n: number) => Math.round(n * 10_000) / 10_000
  if (high <= low || (value >= round(low) && value <= round(high))) return null
  return { value, low: round(low), high: round(high), unit: (tol ?? max)![2] ?? 'mm', over: round(value > high ? value - high : value - low) }
}

export const TOPICS: Record<string, string> = { tool: 'Tool or insert', check: 'Size checks', setting: 'Machine setting', shift: 'During the shift', containment: 'Pieces still here' }

const main = (q: Question, all: Question[]) => all.find((x) => x.id === q.parent_id) ?? q
const usable = (e: Evidence) => e.review !== 'rejected' && e.kind !== 'unknown' && e.clear !== false

export interface Found { e: Evidence; topic: string; question: string }
export function found({ questions, evidence }: Input): Found[] {
  return evidence.filter((e) => e.kind !== 'unknown').map((e) => {
    const q = questions.find((x) => x.id === e.question_id)
    return { e, topic: q ? main(q, questions).topic : 'other', question: q?.text_en ?? '' }
  })
}

const CHANGED = /chang|replac|adjust|reset|edited/i
/** The "not" has to belong to the event: "not changed", but not "after changing the tool, I did not measure". */
const NOT = /(\b(no|not|never|none|nothing|nobody)\b|n['’]t\b)[^.,]{0,14}(chang|replac|adjust|reset|edited|stopp|power|breakdown|trip|alarm|coolant|new )/i
type Signal = 'tool' | 'setting' | 'shift' | 'check'
/** true: it happened. false: it did not. null: this answer does not say. */
export function says(signal: Signal, topic: string, text: string): boolean | null {
  const own = topic === signal
  if (/\b(remember|know|sure|maybe|perhaps)\b/i.test(text)) return null
  if (own && /^\s*(yes|no)[.!]?\s*$/i.test(text)) return /yes/i.test(text)
  if (signal === 'check') {
    if (/\b(no|not|none|never|nothing)\b[^.]{0,20}\bmiss/i.test(text)) return own ? false : null
    if (/(miss|skip|forg[oe]t|\bnot|\bnever|n['’]t|without)[^.]*(check|measur|inspect|gaug)|(check|measur|inspect|gaug)[^.]*(miss|skip|forg[oe]t|not done)/i.test(text)) return true
    return own && /\b(miss|skip|forg[oe]t)/i.test(text) ? true : null
  }
  const about = { tool: /\b(tools?|inserts?|drills?|cutters?|tips?)\b/i, setting: /\b(program(me)?|offsets?|settings?|speeds?|feeds?)\b/i, shift: /stopp|power|breakdown|trip|alarm|coolant|new (material|bar|batch)/i }[signal]
  for (const part of text.split(/[.;]\s+|,\s*but\s+/)) {
    if (!about.test(part) && !own) continue
    const event = signal === 'shift' ? about.test(part) : CHANGED.test(part) || (signal === 'tool' && /worn|broke|chipp/i.test(part))
    if (NOT.test(part) || /^\s*(no|nothing)\b/i.test(part)) { if (own) return false } else if (event) return true
  }
  return null
}

const CAUSE: Record<Exclude<Signal, 'check'>, { name: string; as: string; test: string; proof: string }> = {
  tool: { name: 'Tool or insert change', as: 'a tool or insert change', test: 'Measure pieces made just before and just after the tool change', proof: 'If the fault starts there, it points to the tool change.' },
  setting: { name: 'Program, offset or setting change', as: 'a change to the program, offset or setting', test: 'Compare the program and offsets used with the last approved ones', proof: 'A difference that matches the fault points to the setting.' },
  shift: { name: 'Stoppage, power cut or new material', as: 'a stoppage, power cut or new material', test: 'Measure pieces made just before and just after the stoppage or material change', proof: 'If the fault starts there, it points to that event.' },
}

export interface Reason { name: string; from: Evidence }
export interface Likely { confirmed: string[]; headline: string; note?: string; made: Reason[]; missed: Reason[]; ruledOut: Reason[]; tests: { text: string; proof: string }[] }
export function likely(d: Input): Likely {
  const list = found(d).filter((f) => usable(f.e) && f.e.text_en)
  const read = (s: Signal) => {
    // The answer to the question about this topic speaks before a passing mention elsewhere.
    const hits = list.map((f) => ({ f, said: says(s, f.topic, f.e.text_en!) })).sort((a, b) => +(b.f.topic === s) - +(a.f.topic === s))
    return { yes: hits.find((h) => h.said === true)?.f.e, no: hits.find((h) => h.said === false)?.f.e }
  }
  const keys = ['tool', 'setting', 'shift'] as const
  const r = { tool: read('tool'), setting: read('setting'), shift: read('shift'), check: read('check') }
  const on = keys.filter((k) => r[k].yes)
  const made = on.map((k) => ({ name: CAUSE[k].name, from: r[k].yes! }))
  const missed = r.check.yes ? [{ name: 'A size check was missed', from: r.check.yes }] : []
  const ruledOut = [
    ...keys.filter((k) => r[k].no && !r[k].yes).map((k) => ({ name: CAUSE[k].name, from: r[k].no! })),
    ...(r.check.no && !r.check.yes ? [{ name: 'Missed size check', from: r.check.no }] : []),
  ]
  const names = on.map((k) => CAUSE[k].as).join(', or ')
  const headline = made.length
    ? `The fault may have started with ${names}.${missed.length ? ' A missed size check may then have let the pieces through.' : ''}`
    : missed.length ? 'A missed size check explains why the pieces were not caught. Why they went wrong is not known yet.'
      : 'There is not enough evidence to name a likely cause yet.'
  const uncorrected = measured(d.c.defect) && r.tool.yes && r.setting.no && !r.setting.yes
  return {
    confirmed: d.replies.at(-1)?.statements.filter((s) => s.section === 'cause' && s.status === 'owner').map((s) => s.text) ?? [],
    headline, made, missed, ruledOut,
    note: uncorrected ? 'The offset was not changed when the tool was. A new cutting edge can cut to a different size until the offset is corrected.' : undefined,
    tests: on.map((k) => ({ text: CAUSE[k].test, proof: CAUSE[k].proof })),
  }
}

const BLANKS = [['part_number', 'part number'], ['lot_number', 'lot number'], ['qty_sent', 'pieces sent'], ['qty_rejected', 'pieces rejected'], ['rejected_on', 'rejection date'], ['reply_due', 'reply date']] as const
export interface Gap { text: string; why: string; to: StepName; action: string; topic?: string }
const UNKNOWN = 'The person asked doesn’t know'
export function gaps(d: Input): Gap[] {
  const out: Gap[] = []
  const blank = BLANKS.filter(([k]) => d.c[k] == null).map(([, n]) => n)
  if (blank.length) out.push({ text: `Not filled in: ${blank.join(', ')}`, why: 'Missing from the rejection details', to: 'details', action: 'Fill in' })
  for (const q of d.questions.filter((x) => !x.parent_id)) {
    const ids = [q.id, ...d.questions.filter((x) => x.parent_id === q.id).map((x) => x.id)]
    const got = d.evidence.filter((e) => ids.includes(e.question_id ?? ''))
    if (got.some(usable)) continue
    const why = !got.length ? 'No answer yet' : got.every((e) => e.kind === 'unknown') ? UNKNOWN : got.some((e) => e.review !== 'rejected' && e.kind !== 'unknown') ? 'The answer was not clear' : 'You chose not to use the answer'
    out.push({ text: q.text_en, why, to: 'questions', action: 'Ask', topic: q.topic })
  }
  const silent = d.evidence.filter((e) => usable(e) && !e.text_en).length
  if (silent) out.push({ text: `${silent} ${silent === 1 ? 'answer has' : 'answers have'} no English text`, why: 'Setu can’t use a voice note or photo until someone writes down what it says', to: 'answers', action: 'Write it' })
  if (d.evidence.some(usable) && !d.evidence.some((e) => e.kind === 'photo' && usable(e))) {
    out.push({ text: 'Photo of the inspection sheet or tool record', why: 'Every answer so far is from memory', to: 'questions', action: 'Ask', topic: 'record' })
  }
  return out
}

export interface Next { text: string; why?: string; to?: StepName; action?: string }
export function next(d: Input): Next[] {
  const { c } = d
  if (c.status === 'approved') return [{ text: 'Send the approved reply and note anything you promised', to: 'reply', action: 'Open reply' }]
  if (c.status === 'details') return [{ text: 'Check the details read from the notice', why: 'The questions for the operator depend on them', to: 'details', action: 'Check details' }]
  const out: Next[] = []
  const open = gaps(d).filter((g) => g.topic && g.topic !== 'record')
  const held = found(d).filter((f) => f.topic === 'containment' && usable(f.e) && f.e.text_en)
  const loose = held.some((f) => /^\s*no\b|\bnot\b[^.]*\b(aside|separate)|n['’]t\b[^.]*\b(aside|separate)/i.test(f.e.text_en!))
  if (loose) out.push({ text: 'Make sure no pieces from this lot can be sent out', why: 'The answer does not say they are kept aside', to: 'answers', action: 'See answer' })
  else if (open.some((g) => g.topic === 'containment')) out.push({ text: 'Find any pieces from this lot in the shop and keep them aside', why: 'Stops more faulty pieces reaching the customer', to: 'questions', action: 'Ask about them' })

  const waiting = d.evidence.filter((e) => e.review === 'pending' && e.kind !== 'unknown').length
  if (waiting) out.push({ text: `Check ${waiting} ${waiting === 1 ? 'answer' : 'answers'}`, why: 'Only accepted answers go into the reply', to: 'answers', action: 'Check answers' })

  const others = open.filter((g) => g.topic !== 'containment'), rest = others.length
  const ask = others.every((g) => g.why === UNKNOWN) ? 'someone else' : 'the person who ran the job'
  const asked = d.invites.filter((i) => live(i) && !i.answered_at)
  const name = (i: Invite) => d.people.find((p) => p.id === i.operator_id)?.name ?? 'the operator'
  const late = asked.find(reminderDue)
  if (late) out.push(late.reminder_count >= 2 ? { text: `Call ${name(late)} or ask someone else`, why: 'No answer after 2 reminders', to: 'questions', action: 'Open questions' } : { text: `Send ${name(late)} a reminder`, to: 'questions', action: 'Send reminder' })
  else if (asked.length) out.push({ text: `Wait for ${name(asked[0])} to answer`, why: 'Setu shows here when a reminder is due' })
  else if (rest) out.push({ text: `Ask ${ask} about ${rest} open ${rest === 1 ? 'question' : 'questions'}`, to: 'questions', action: 'Choose who to ask' })

  const cause = likely(d)
  if (!cause.confirmed.length) for (const t of cause.tests) out.push({ text: t.text, why: t.proof })
  if (c.status === 'review') out.push({ text: 'Check the reply and approve it', to: 'reply', action: 'Open reply' })
  else if (d.evidence.some((e) => e.review === 'accepted')) out.push({ text: 'Write the reply', why: open.length ? 'Open points will say “Not confirmed yet”' : undefined, to: 'answers', action: 'Go to answers' })
  return out
}
