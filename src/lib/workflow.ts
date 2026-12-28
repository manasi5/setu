import { live } from './format.ts'
import type { Case, Invite, Promise_ } from './types'

/** Where the customer relationship stands, next to the work in Setu that moves it on. */
export const STAGES = [
  { id: 'received', name: 'Complaint received', work: 'Check the details' },
  { id: 'investigation', name: 'Investigation', work: 'Ask the operator' },
  { id: 'evidence', name: 'Evidence review', work: 'Check the answers' },
  { id: 'reply', name: 'Customer reply', work: 'Approve and send the reply' },
  { id: 'follow', name: 'Follow-up', work: 'Keep what you promised' },
  { id: 'closed', name: 'Closed', work: 'Nothing left to do' },
] as const
export type Stage = (typeof STAGES)[number]['id']

type C = Pick<Case, 'id' | 'status'>
/** From saved records only. Nobody sets a stage by hand, so it cannot disagree with the case. */
export function stageOf(c: C, invites: Invite[], promises: Pick<Promise_, 'case_id' | 'done_at'>[]): Stage {
  if (c.status === 'approved') return promises.some((p) => p.case_id === c.id && !p.done_at) ? 'follow' : 'closed'
  if (c.status === 'details') return 'received'
  if (c.status === 'review') return 'reply'
  const open = invites.filter(live)
  return open.length && open.every((i) => i.answered_at) ? 'evidence' : 'investigation'
}

export interface NetCase extends C { invites: Invite[]; questions: { topic: string; status: string; parent_id: string | null }[]; reply_due: string | null; approved_at: string | null }
export interface NetAccount<T extends NetCase> { id: string; cases: T[]; promises: Pick<Promise_, 'case_id' | 'done_at'>[] }
export interface Path<T> { account: string; c: T; topics: string[]; stage: Stage }
const ASKED = ['tool', 'check', 'setting', 'shift', 'containment']

/** Each rejection's way through the diagram: customer, rejection, answers received, step. Open ones first, soonest reply first. */
export function pathsOf<T extends NetCase>(accounts: NetAccount<T>[]): Path<T>[] {
  const done = (p: Path<T>) => p.c.status === 'approved'
  return accounts.flatMap((a) => a.cases.map((c): Path<T> => {
    const got = c.questions.filter((q) => !q.parent_id && q.status === 'answered').map((q) => (ASKED.includes(q.topic) ? q.topic : 'other'))
    return { account: a.id, c, topics: got.length ? [...new Set(got)] : ['none'], stage: stageOf(c, c.invites, a.promises) }
  })).sort((a, b) => +done(a) - +done(b) ||
    (done(a) ? (b.c.approved_at ?? '').localeCompare(a.c.approved_at ?? '') : (a.c.reply_due ?? '9').localeCompare(b.c.reply_due ?? '9')))
}
