import { Link } from 'react-router-dom'
import { Alert } from '@/components/ui'
import { caseTitle, date, daysLeft, due } from '@/lib/format'
import type { Case, Customer, Invite, Promise_, Question } from '@/lib/types'
import { cn } from '@/lib/utils'
import { type Stage, STAGES, stageOf } from '@/lib/workflow'

export type Account = Pick<Customer, 'id' | 'name'> & { cases: (Case & { invites: Invite[]; questions: Pick<Question, 'topic' | 'status' | 'parent_id'>[] })[]; promises: Promise_[] }
interface Card { key: string; to: string; title: string; note: string; when: string; late: boolean; sort: string; stage: Stage }

const cardsOf = (accounts: Account[]): Card[] => accounts.flatMap((a) => [
  ...a.cases.map((c): Card => {
    const stage = stageOf(c, c.invites, a.promises), d = due(c.reply_due), open = c.status !== 'approved'
    return { key: c.id, to: `/app/rejections/${c.id}`, title: a.name, note: caseTitle(c), when: open ? d.text : `Replied ${date(c.approved_at)}`, late: open && d.late, sort: open ? c.reply_due ?? '9' : c.approved_at ?? '9', stage }
  }).filter((c) => c.stage !== 'follow'), // the promise below stands for it
  ...a.promises.filter((p) => !p.done_at).map((p): Card => ({
    key: p.id, to: `/app/customers/${a.id}`, title: a.name, note: p.text, when: p.due_on ? `By ${date(p.due_on)}` : 'No date', late: !!p.due_on && daysLeft(p.due_on) < 0, sort: p.due_on ?? '9', stage: 'follow',
  })),
]).sort((a, b) => a.sort.localeCompare(b.sort))

/** Every customer's rejections and promises, from complaint to closed. A row per stage, so it reads the same on a phone. */
export function Workflow({ accounts }: { accounts: Account[] }) {
  const cards = cardsOf(accounts)
  return (
    <ol aria-label="Workflow">
      {STAGES.map((s, n) => {
        const here = cards.filter((c) => c.stage === s.id), shown = s.id === 'closed' ? here.slice(-6).reverse() : here
        return (
          <li key={s.id} aria-label={s.name} className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4 pb-8 last:pb-0 lg:grid-cols-[2rem_14rem_minmax(0,1fr)]">
            {n < STAGES.length - 1 && <span className="absolute top-8 bottom-0 left-4 w-px bg-border" aria-hidden />}
            <span className={cn('grid size-8 place-items-center rounded-full border text-sm', here.length ? 'border-signal text-signal' : 'text-muted-foreground')} aria-hidden>{n + 1}</span>
            <div className="pt-0.5">
              <h2 className="font-semibold">{s.name}</h2>
              <p className="text-sm text-muted-foreground">{s.work}</p>
            </div>
            <div className="max-lg:col-start-2 max-lg:mt-3">
              {shown.length ? (
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {shown.map((c) => (
                    <li key={c.key}>
                      <Link to={c.to} className="grid h-full content-start gap-0.5 rounded-lg border bg-card p-3.5 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                        <span className="font-medium">{c.title}</span>
                        <span className="line-clamp-2 text-sm text-muted-foreground">{c.note}</span>
                        <span className="mt-1.5 text-sm">{c.late ? <Alert>{c.when}</Alert> : c.when}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="pt-1 text-sm text-muted-foreground">None</p>}
              {here.length > shown.length && <p className="mt-2 text-sm text-muted-foreground">{here.length - shown.length} older</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** One rejection's place in the same workflow. */
export function Track({ stage }: { stage: Stage }) {
  const at = STAGES.findIndex((s) => s.id === stage)
  return (
    <span className="mt-2.5 block">
      <span className="flex max-w-sm gap-1" aria-hidden>{STAGES.map((s, n) => <span key={s.id} className={cn('h-1 flex-1 rounded-full', n <= at ? 'bg-signal' : 'bg-accent')} />)}</span>
      <span className="mt-1.5 block text-sm text-muted-foreground">Step {at + 1} of {STAGES.length}: {STAGES[at].name}</span>
    </span>
  )
}
