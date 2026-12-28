import type { Case, Evidence, Invite } from './types'

const DAY = 86_400_000
const local = (iso: string) => (iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso))
export const date = (iso: string | null) =>
  iso ? local(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

export function daysLeft(iso: string) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((+local(iso) - +today) / DAY)
}
export function due(iso: string | null): { text: string; late: boolean } {
  if (!iso) return { text: 'No reply date', late: false }
  const n = daysLeft(iso)
  if (n < 0) return { text: `${-n} ${n === -1 ? 'day' : 'days'} late`, late: true }
  return { text: n === 0 ? 'Reply today' : n === 1 ? 'Reply by tomorrow' : `Reply in ${n} days`, late: n === 0 }
}

export const caseTitle = (c: Pick<Case, 'part_name' | 'lot_number'>) =>
  [c.part_name ?? 'New rejection', c.lot_number && `lot ${c.lot_number}`].filter(Boolean).join(', ')

const NUMBER = /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter|dozen|hundred|thousand)\b/i
/** Speech-to-text often mishears times and counts, so a person should listen before accepting them. */
export const numbersToCheck = (e: Pick<Evidence, 'kind' | 'text_en' | 'text_original'>) =>
  e.kind === 'voice' && NUMBER.test(`${e.text_en ?? ''} ${e.text_original ?? ''}`.replace(/[०-९]/g, '0'))

export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
export const live = (i: Invite) => !i.revoked_at && +new Date(i.expires_at) > Date.now()
export const reminderDue = (i: Invite) => live(i) && !i.answered_at && +new Date(i.next_reminder_at) < Date.now()

export const WAITING = 'Waiting for answers'
/** One line that says what the case is waiting for. */
export function stage(c: Pick<Case, 'status' | 'approved_at'>, invites: Invite[]): string {
  if (c.status === 'approved') return `Reply approved ${date(c.approved_at)}`
  if (c.status === 'details') return 'Check the details'
  if (c.status === 'review') return 'Reply ready to check'
  const open = invites.filter((i) => live(i))
  if (!open.length) return 'Choose who to ask'
  if (open.every((i) => i.answered_at)) return 'Answers ready to check'
  if (open.some((i) => reminderDue(i) && i.reminder_count >= 2)) return 'No answer after 2 reminders'
  return open.some(reminderDue) ? 'Reminder due' : WAITING
}
