import { Check, CircleHelp, Eye, FileText, MessageSquareText, PenLine, Send } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Evidence } from '@/lib/types'
import { cn } from '@/lib/utils'
import type { CaseData, Step } from './Case'

interface Moment { at: string; what: string; who: string; icon: typeof Eye; step: Step; by: 'setu' | 'person' | 'decision' }
const KIND: Record<Evidence['kind'], string> = { voice: 'voice', photo: 'photo', text: 'written', unknown: 'don’t know' }
/** "rules" means Setu's fixed rules did the work, with no AI model. */
const maker = (by: string | null) => (by && by !== 'rules' ? 'Setu, using AI' : 'Setu, using fixed rules')

/** Built only from saved records, so it shows what happened and nothing else. */
function moments(d: CaseData): Moment[] {
  const name = (id?: string) => d.people.find((p) => p.id === id)?.name ?? 'Operator'
  const list: Moment[] = [{ at: d.c.created_at, what: 'Rejection added', who: d.c.customers.name, icon: FileText, step: 'details', by: 'person' }]
  if (d.questions.length) list.push({ at: d.questions.reduce((a, q) => (q.created_at < a ? q.created_at : a), d.questions[0].created_at), what: `${d.questions.filter((q) => !q.parent_id).length} questions prepared`, who: 'Setu', icon: CircleHelp, step: 'questions', by: 'setu' })
  for (const i of d.invites) {
    list.push({ at: i.created_at, what: 'Link made', who: `For ${name(i.operator_id)}`, icon: Send, step: 'questions', by: 'person' })
    if (i.opened_at) list.push({ at: i.opened_at, what: 'Link opened', who: name(i.operator_id), icon: Eye, step: 'questions', by: 'person' })
    // One entry per person, timed at their latest answer.
    const said = d.evidence.filter((e) => e.invite_id === i.id)
    if (said.length) {
      const kinds = (Object.keys(KIND) as Evidence['kind'][]).flatMap((k) => { const n = said.filter((e) => e.kind === k).length; return n ? [`${n} ${KIND[k]}`] : [] })
      list.push({ at: said.at(-1)!.created_at, what: `${said.length} ${said.length === 1 ? 'answer' : 'answers'} from ${name(i.operator_id)}`, who: kinds.join(', '), icon: MessageSquareText, step: 'answers', by: 'person' })
    }
  }
  for (const r of d.replies) {
    list.push({ at: r.created_at, what: 'Reply drafted', who: maker(r.generated_by), icon: PenLine, step: 'reply', by: 'setu' })
    if (r.approved_at) list.push({ at: r.approved_at, what: 'Reply approved', who: 'Your workshop', icon: Check, step: 'reply', by: 'decision' })
  }
  return list.sort((a, b) => b.at.localeCompare(a.at))
}
const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function Timeline({ d, to, children }: { d: CaseData; to: (s: Step) => void; children?: ReactNode }) {
  const list = moments(d)
  const items = (
    <ol className="relative">
      {list.map((m, n) => (
        <li key={`${m.at}-${n}`} className="relative">
          {n < list.length - 1 && <span className="absolute top-9 bottom-[-0.5rem] left-[1.4rem] w-px bg-border" aria-hidden />}
          <button onClick={() => to(m.step)} className="flex w-full gap-3 rounded-lg p-2 text-left transition-colors outline-none hover:bg-muted focus-visible:bg-muted">
            <span className={cn('relative grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground', m.by === 'setu' && 'text-signal', m.by === 'decision' && 'bg-primary text-primary-foreground')}><m.icon className="size-3.5" aria-hidden /></span>
            <span className="min-w-0 text-sm">
              <span className="block font-medium">{m.what}</span>
              <span className="block text-muted-foreground">{m.who}</span>
              <time dateTime={m.at} className="block text-muted-foreground">{time(m.at)}</time>
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
  return (
    <>
      <aside className="max-xl:hidden" aria-label="About this case">
        <div className="sticky top-10 -mr-2 max-h-[calc(100dvh-5rem)] overflow-y-auto">
          {children}
          <h2 className="mb-2 px-2 font-semibold">Case history</h2>
          {items}
        </div>
      </aside>
      <details className="border-t pt-4 xl:hidden">
        <summary className="cursor-pointer py-2 font-semibold">Case history</summary>
        {items}
      </details>
    </>
  )
}
