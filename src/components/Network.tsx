import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Account } from '@/components/Workflow'
import { caseTitle, due } from '@/lib/format'
import { cn } from '@/lib/utils'
import { pathsOf, STAGES } from '@/lib/workflow'

const TOPICS: [string, string][] = [['tool', 'Tool or insert'], ['check', 'Size checks'], ['setting', 'Machine setting'], ['shift', 'During the shift'], ['containment', 'Pieces still here'], ['other', 'Other answers'], ['none', 'No answers yet']]
const LAYERS = ['Customers', 'Rejections', 'Answers received', 'Workflow step']
const X = [12, 37, 63, 88], MOST = 7, ROW = 92
interface Node { id: string; layer: number; label: string; full?: string; note?: string; late?: boolean; inside: ReactNode; to?: string; y: number }

/**
 * The workflow drawn like a neural network. Bright lines are real records; faint ones are the ways a rejection could go.
 * Point at, or tap, any circle to follow what passes through it.
 */
export function Network({ accounts }: { accounts: Account[] }) {
  const [over, setOver] = useState<string | null>(null), [kept, setKept] = useState<string | null>(null)
  const all = pathsOf(accounts), paths = all.slice(0, MOST)
  if (!paths.length) return null

  const routes = paths.map((p) => ({ customer: `c-${p.account}`, rejection: `r-${p.c.id}`, topics: p.topics.map((t) => `t-${t}`), step: `s-${p.stage}` }))
  const count = (id: string) => routes.filter((r) => r.step === id || r.topics.includes(id)).length || ''
  const layers: Omit<Node, 'y' | 'layer'>[][] = [
    accounts.filter((a) => paths.some((p) => p.account === a.id)).map((a) => ({ id: `c-${a.id}`, label: a.name, inside: a.name[0]?.toUpperCase(), to: `/app/customers/${a.id}` })),
    paths.map(({ c }) => {
      const d = due(c.reply_due), open = c.status !== 'approved'
      return { id: `r-${c.id}`, label: c.part_name ?? caseTitle(c), full: `${caseTitle(c)}, ${open ? d.text : 'Replied'}`, note: [c.part_name && c.lot_number, open ? d.text : 'Replied'].filter(Boolean).join(', '), late: open && d.late, inside: <span className="size-2.5 rounded-full bg-current" />, to: `/app/rejections/${c.id}` }
    }),
    TOPICS.filter(([t]) => t !== 'other' || count('t-other')).map(([t, label]) => ({ id: `t-${t}`, label, inside: count(`t-${t}`) })),
    STAGES.map((s) => ({ id: `s-${s.id}`, label: s.name, inside: count(`s-${s.id}`) })),
  ]
  const height = Math.max(...layers.map((l) => l.length)) * ROW
  const nodes = layers.flatMap((l, layer) => l.map((n, i): Node => ({ ...n, layer, y: ((i + 0.5) * height) / l.length - 14 })))
  const at = new Map(nodes.map((n) => [n.id, n]))

  const active = over ?? kept
  const through = active ? routes.filter((r) => [r.customer, r.rejection, r.step, ...r.topics].includes(active)) : []
  const linesOf = (list: typeof routes) => new Set(list.flatMap((r) => [`${r.customer}|${r.rejection}`, ...r.topics.flatMap((t) => [`${r.rejection}|${t}`, `${t}|${r.step}`])]))
  const real = linesOf(routes), lit = linesOf(through)
  const used = new Set(routes.flatMap((r) => [r.customer, r.rejection, r.step, ...r.topics]))
  const on = new Set(through.flatMap((r) => [r.customer, r.rejection, r.step, ...r.topics]))

  // Every possible line between rejections, answers and steps. A customer only ever links to its own rejections.
  const lines = [...real].map((k) => k.split('|')).concat(
    [1, 2].flatMap((l) => layers[l].flatMap((a) => layers[l + 1].map((b) => [a.id, b.id]))).filter(([a, b]) => !real.has(`${a}|${b}`)),
  ).map(([a, b]) => ({ key: `${a}|${b}`, a: at.get(a)!, b: at.get(b)! })).sort((p, q) => +real.has(p.key) - +real.has(q.key) || +lit.has(p.key) - +lit.has(q.key))

  return (
    <section aria-label="Workflow diagram" className="mb-12">
      <div className="overflow-x-auto rounded-xl border bg-card" tabIndex={0} role="group" aria-label="Diagram">
        <div className="px-2 pt-5 pb-3">
          <div className="relative h-7 text-sm text-muted-foreground max-sm:h-10 max-sm:text-xs" aria-hidden>
            {LAYERS.map((l, i) => <span key={l} className="absolute -translate-x-1/2 text-center max-sm:w-[21%] sm:whitespace-nowrap" style={{ left: `${X[i]}%` }}>{l}</span>)}
          </div>
          <div className="relative" style={{ height }}>
            <svg className="absolute inset-0 size-full" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" fill="none" aria-hidden>
              {lines.map(({ key, a, b }) => {
                const x1 = X[a.layer], x2 = X[b.layer], mid = (x1 + x2) / 2, bright = lit.has(key), known = real.has(key)
                return <path key={key} data-line={known ? 'real' : 'possible'} data-lit={bright || undefined} vectorEffect="non-scaling-stroke" d={`M${x1} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${x2} ${b.y}`}
                  className={cn('transition-opacity', known ? 'stroke-signal' : 'stroke-muted-foreground', bright && 'net-flow')}
                  strokeWidth={bright ? 2.5 : known ? 1.75 : 1} opacity={bright ? 1 : known ? (active ? 0.2 : 0.7) : active ? 0.07 : 0.16} />
              })}
            </svg>
            <ul>
              {nodes.map((n) => {
                const dim = active ? !on.has(n.id) && n.id !== active : !used.has(n.id)
                const look = cn('group absolute flex w-40 max-xl:w-[21%] -translate-x-1/2 -translate-y-5 flex-col items-center text-center outline-none')
                const body = (
                  <>
                    <span className={cn('grid size-10 place-items-center rounded-full border-2 bg-card font-medium transition-colors group-hover:bg-muted group-focus-visible:ring-3 group-focus-visible:ring-ring/50',
                      dim ? 'border-border text-muted-foreground' : n.late ? 'border-warn text-warn' : used.has(n.id) ? 'border-signal text-signal' : 'border-border text-muted-foreground', on.has(n.id) && 'bg-muted')}>{n.inside}</span>
                    <span className={cn('mt-1 line-clamp-2 max-w-full rounded bg-card/85 px-1 text-sm leading-tight break-words max-sm:px-0 max-sm:text-xs transition-colors', dim && 'text-muted-foreground')}>{n.label}</span>
                    {n.note && <span className={cn('rounded bg-card/85 px-1 text-xs leading-tight max-sm:hidden', n.late && !dim ? 'text-warn' : 'text-muted-foreground')}>{n.note}</span>}
                  </>
                )
                const watch = { onPointerEnter: (e: React.PointerEvent) => e.pointerType === 'mouse' && setOver(n.id), onPointerLeave: () => setOver(null), onFocus: () => setOver(n.id), onBlur: () => setOver(null) }
                return (
                  <li key={n.id} className="contents">
                    {n.to
                      ? <Link to={n.to} title={n.full ?? n.label} aria-label={n.full ?? n.label} className={look} style={{ left: `${X[n.layer]}%`, top: n.y }} {...watch}>{body}</Link>
                      : <button type="button" aria-pressed={kept === n.id} className={look} style={{ left: `${X[n.layer]}%`, top: n.y }} {...watch} onClick={() => setKept(kept === n.id ? null : n.id)}>{body}</button>}
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </div>
      {all.length > paths.length && <p className="mt-2 text-sm text-muted-foreground">Showing {paths.length} of {all.length} rejections. The rest are below.</p>}
    </section>
  )
}
