import type { ReactNode } from 'react'
import { Alert } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { date } from '@/lib/format'
import { fileUrl, useAction } from '@/lib/hooks'
import { found, gaps, likely, type Measure, measured, next, type Reason, TOPICS } from '@/lib/investigate'
import type { Evidence } from '@/lib/types'
import { cn } from '@/lib/utils'
import type { CaseData, StepProps } from './Case'

const KIND: Record<Evidence['kind'], string> = { voice: 'voice note', photo: 'photo', text: 'written answer', unknown: '' }
const count = (n: number | null) => n?.toLocaleString('en-IN')
const who = (d: CaseData, e: Evidence) => d.people.find((p) => p.id === d.invites.find((i) => i.id === e.invite_id)?.operator_id)?.name ?? 'Operator'

/** One page that answers five questions in order. It only reads saved records; the other steps change them. */
export default function Investigation({ d, to }: StepProps) {
  const { go } = useAction()
  const { c } = d
  const size = measured(c.defect), list = found(d), missing = gaps(d), cause = likely(d), steps = next(d)
  const first = steps.findIndex((s) => s.to)
  const file = d.files[0]
  const facts = [
    ['Pieces rejected', c.qty_rejected == null ? null : c.qty_sent == null ? count(c.qty_rejected) : `${count(c.qty_rejected)} of ${count(c.qty_sent)}`],
    ['Part number', c.part_number], ['Rejected on', date(c.rejected_on)], ['Reply by', date(c.reply_due)],
  ].filter((f) => f[1])

  return (
    <div className="grid gap-10">
      <Part id="happened" title="What happened">
        <div className="rounded-lg border bg-card">
          <div className="p-5">
            <p className="text-lg font-medium text-pretty">{c.defect ?? 'The defect is not filled in yet.'}</p>
            {size && <Scale m={size} />}
          </div>
          {facts.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t px-5 py-4 sm:grid-cols-4">
              {facts.map(([k, v]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="font-medium break-words">{v}</dd></div>)}
            </dl>
          )}
        </div>
      </Part>

      <Part id="evidence" title="Available evidence">
        <ul className="divide-y rounded-lg border bg-card">
          {(file || c.source_text) && (
            <Line label="Customer’s notice" note={file ? file.name : 'Pasted text'}
              right={<Button size="sm" variant="ghost" className="-mt-1.5 max-sm:-ml-3 sm:-mr-3" onClick={() => (file ? go('open', async () => { window.open(await fileUrl(file.path), '_blank', 'noopener') }) : to('details'))}>{file ? 'Open file' : 'See details'}</Button>}>
              {c.rejected_on ? `Rejected at the customer’s inspection on ${date(c.rejected_on)}` : 'Rejected by the customer'}
            </Line>
          )}
          {list.map(({ e, topic, question }) => (
            <Line key={e.id} label={TOPICS[topic] ?? question} note={`${who(d, e)}, ${KIND[e.kind]}, ${date(e.created_at)}`} dim={e.review === 'rejected'}
              right={e.review === 'rejected' ? <span className="text-sm text-muted-foreground">Not used</span>
                : e.review === 'accepted' ? <span className="text-sm text-muted-foreground">Accepted</span>
                  : <Alert>{e.clear === false ? 'Not clear' : 'Not checked'}</Alert>}>
              {e.text_en ?? e.text_original ?? `A ${KIND[e.kind]} with no English text yet`}
            </Line>
          ))}
        </ul>
        {!list.length && <p className="mt-3 text-muted-foreground">Nothing from the shop floor yet.</p>}
      </Part>

      <Part id="missing" title="Missing information">
        {missing.length ? (
          <ul className="divide-y rounded-lg border bg-card">
            {missing.map((g) => (
              <li key={g.text} className="flex items-center gap-4 px-5 py-3.5">
                <span className="min-w-0 flex-1"><span className="block">{g.text}</span><span className="block text-sm text-muted-foreground">{g.why}</span></span>
                {c.status !== 'approved' && (c.status !== 'details' || g.to === 'details') && <Button size="sm" variant="outline" aria-label={`${g.action}: ${g.text}`} onClick={() => to(g.to)}>{g.action}</Button>}
              </li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground">{d.questions.length ? 'Every question has an answer.' : 'The questions are written after you check the details.'}</p>}
      </Part>

      <Part id="cause" title="Likely root cause" tag={!cause.confirmed.length && cause.made.length + cause.missed.length > 0 && <Alert>Not confirmed</Alert>}>
        <div className="rounded-lg border bg-card">
          <div className="p-5">
            {cause.confirmed.length ? (
              <><p className="text-sm text-muted-foreground">Confirmed by your workshop</p>{cause.confirmed.map((t) => <p key={t} className="mt-1 text-lg font-medium text-pretty">{t}</p>)}</>
            ) : <p className="text-lg font-medium text-pretty">{cause.headline}</p>}
            {cause.note && !cause.confirmed.length && <p className="mt-2 text-pretty text-muted-foreground">{cause.note}</p>}
          </div>
          {cause.made.length + cause.missed.length + cause.ruledOut.length > 0 && (
            <dl className="divide-y border-t">
              <Reasons title="Why it went wrong" list={cause.made} d={d} none="Not known yet" />
              <Reasons title="Why it was not caught" list={cause.missed} d={d} none="Not known yet" />
              {cause.ruledOut.length > 0 && <Reasons title="Answers say no" list={cause.ruledOut} d={d} />}
            </dl>
          )}
        </div>
      </Part>

      <Part id="next" title="Recommended next actions">
        <ol className="divide-y rounded-lg border bg-card">
          {steps.map((s, n) => (
            <li key={s.text} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
              <span className="w-5 shrink-0 self-start text-muted-foreground tabular-nums">{n + 1}</span>
              <span className="min-w-0 flex-1 basis-52"><span className="block font-medium">{s.text}</span>{s.why && <span className="block text-sm text-muted-foreground">{s.why}</span>}</span>
              {s.to && <Button size="sm" variant={n === first ? 'default' : 'outline'} className="max-sm:ml-9" onClick={() => to(s.to!)}>{s.action}</Button>}
            </li>
          ))}
        </ol>
      </Part>
    </div>
  )
}

/** Jumps to a part of the page, and says how much is in it. */
export function Contents({ d }: { d: CaseData }) {
  const cause = likely(d)
  const items = [
    ['happened', 'What happened', ''], ['evidence', 'Available evidence', found(d).length + (d.files.length || d.c.source_text ? 1 : 0)], ['missing', 'Missing information', gaps(d).length],
    ['cause', 'Likely root cause', cause.confirmed.length ? 'Confirmed' : ''], ['next', 'Next actions', next(d).length],
  ] as const
  return (
    <nav className="mb-8" aria-label="On this page">
      <h2 className="mb-2 px-2 font-semibold">On this page</h2>
      {items.map(([id, name, n]) => (
        <a key={id} href={`#${id}`} className="flex justify-between rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:bg-muted">
          {name}<span className="tabular-nums">{n}</span>
        </a>
      ))}
    </nav>
  )
}

const Part = ({ id, title, tag, children }: { id: string; title: string; tag?: ReactNode; children: ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-8">
    <div className="mb-3 flex min-h-7 items-center gap-3"><h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2>{tag}</div>
    {children}
  </section>
)

const Line = ({ label, note, right, dim, children }: { label: string; note: string; right: ReactNode; dim?: boolean; children: ReactNode }) => (
  <li className="grid gap-x-5 gap-y-1 px-5 py-3.5 sm:grid-cols-[9rem_minmax(0,1fr)_auto]">
    <span className="text-sm text-muted-foreground sm:pt-0.5">{label}</span>
    <span className="min-w-0"><span className={cn('block break-words', dim && 'text-muted-foreground line-through')}>{children}</span><span className="block text-sm text-muted-foreground">{note}</span></span>
    <span className="flex items-start sm:justify-end">{right}</span>
  </li>
)

const Reasons = ({ title, list, d, none }: { title: string; list: Reason[]; d: CaseData; none?: string }) => (
  <div className="grid gap-x-5 gap-y-1 px-5 py-3.5 sm:grid-cols-[9rem_minmax(0,1fr)]">
    <dt className="text-sm text-muted-foreground sm:pt-0.5">{title}</dt>
    <dd className="grid gap-3">
      {list.length ? list.map((r) => (
        <div key={r.name}><p className="font-medium">{r.name}</p><p className="text-sm text-pretty text-muted-foreground">{who(d, r.from)}{r.from.review === 'pending' && ' (not checked yet)'}: “{r.from.text_en}”</p></div>
      )) : <p className="text-muted-foreground">{none}</p>}
    </dd>
  </div>
)

/** The measured size against the drawing limits, drawn to scale. */
function Scale({ m }: { m: Measure }) {
  const pad = (Math.max(m.high, m.value) - Math.min(m.low, m.value)) * 0.18
  const from = Math.min(m.low, m.value) - pad, to = Math.max(m.high, m.value) + pad
  const at = (n: number) => `${((n - from) / (to - from)) * 100}%`
  const places = Math.max(...[m.low, m.high, m.value].map((n) => String(n).split('.')[1]?.length ?? 0))
  const f = (n: number) => n.toFixed(places)
  const text = `${f(Math.abs(m.over))} ${m.unit} ${m.over > 0 ? 'above the upper' : 'below the lower'} limit`
  return (
    <figure className="mt-5 max-w-xl">
      <div className="relative h-14 text-sm tabular-nums" role="img" aria-label={`Measured ${f(m.value)} ${m.unit}. Allowed ${f(m.low)} to ${f(m.high)} ${m.unit}.`}>
        <span className="absolute inset-x-0 top-9 h-1.5 rounded-full bg-secondary" />
        <span className="absolute top-9 h-1.5 bg-muted-foreground" style={{ left: at(m.low), width: `calc(${at(m.high)} - ${at(m.low)})` }} />
        <span className="absolute top-0 -translate-x-1/2 font-medium whitespace-nowrap text-warn" style={{ left: at(m.value) }}>{f(m.value)}</span>
        <span className="absolute top-7 h-5.5 w-0.5 -translate-x-1/2 bg-warn" style={{ left: at(m.value) }} />
      </div>
      <figcaption className="flex flex-wrap justify-between gap-x-6 text-sm">
        <span className="text-muted-foreground">Allowed {f(m.low)} to {f(m.high)} {m.unit}</span><span className="text-warn">{text}</span>
      </figcaption>
    </figure>
  )
}
