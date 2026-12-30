import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Alert, Empty, Loading, Page } from '@/components/ui'
import { buttonVariants } from '@/components/ui/button'
import { caseTitle, daysLeft, due, stage, WAITING } from '@/lib/format'
import { useData } from '@/lib/hooks'
import { db, must } from '@/lib/supabase'
import type { Case, Customer, Invite, Promise_ } from '@/lib/types'
import { cn } from '@/lib/utils'

type Full = Customer & { cases: (Case & { invites: Invite[] })[]; promises: Promise_[] }
interface Item { key: string; to: string; customer: string; what: string; next: string; on: string | null; when: string; late: boolean; waiting: boolean; tag: string }

/** Everything open, from real rows: rejections without an approved reply, and promises not yet kept. */
const itemsOf = (customers: Full[]): Item[] => customers.flatMap((c) => [
  ...c.cases.filter((x) => x.status !== 'approved').map((x) => {
    const d = due(x.reply_due), next = stage(x, x.invites)
    return { key: x.id, to: `/app/rejections/${x.id}`, customer: c.name, what: caseTitle(x), next, on: x.reply_due, when: d.text, late: d.late, waiting: next === WAITING, tag: x.lot_number ?? x.part_name ?? 'New rejection' }
  }),
  ...c.promises.filter((p) => !p.done_at && p.due_on).map((p) => {
    const n = daysLeft(p.due_on!)
    return { key: p.id, to: `/app/customers/${c.id}`, customer: c.name, what: p.text, next: 'Keep this promise', on: p.due_on, when: n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} late` : n === 0 ? 'Due today' : `Due in ${n} ${n === 1 ? 'day' : 'days'}`, late: n <= 0, waiting: n > 7, tag: 'Promise' }
  }),
]).sort((a, b) => (a.on ?? '9').localeCompare(b.on ?? '9'))

export default function CommandCentre() {
  const { data, error, refresh } = useData(async () =>
    itemsOf(must(await db.from('customers').select('*, cases(*, invites(*)), promises(*)')) as Full[]), [])
  const now = data?.filter((i) => !i.waiting) ?? [], later = data?.filter((i) => i.waiting) ?? []
  return (
    <Page title="Command Centre" action={<Link to="/app/rejections/new" className={buttonVariants()}>Add rejection</Link>}>
      {!data ? <Loading error={error} retry={refresh} /> : !data.length ? (
        <Empty title="Nothing is waiting for you"><Link to="/app/customers" className={buttonVariants({ variant: 'outline' })}>See customers</Link></Empty>
      ) : (
        <div className="grid gap-12">
          <Week items={data} />
          <Group title="Needs you" items={now} none="Nothing right now" />
          {later.length > 0 && <Group title="Waiting" items={later} />}
        </div>
      )}
    </Page>
  )
}

function Group({ title, items, none }: { title: string; items: Item[]; none?: string }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {items.length ? (
        <ul className="divide-y border-y">
          {items.map((i) => (
            <li key={i.key}>
              <Link to={i.to} className="group grid items-center gap-x-6 gap-y-1 rounded-md py-4 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-3 lg:grid-cols-[minmax(0,1fr)_14rem_8.5rem]">
                <span className="min-w-0">
                  <span className="block font-medium">{i.customer}</span>
                  <span className="line-clamp-2 text-sm text-muted-foreground">{i.what}</span>
                </span>
                <span className="flex items-center gap-2 text-primary-soft">
                  {i.next}<ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
                <span className="text-sm text-muted-foreground lg:justify-self-end">{i.late ? <Alert>{i.when}</Alert> : i.when}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted-foreground">{none}</p>}
    </section>
  )
}

/** The next seven days, with each reply and promise on the day it is due. Phones and tablets use the list below instead. */
function Week({ items }: { items: Item[] }) {
  const late = items.filter((i) => i.on && daysLeft(i.on) < 0)
  const days = Array.from({ length: 7 }, (_, n) => {
    const d = new Date()
    d.setDate(d.getDate() + n)
    return { n, name: n ? d.toLocaleDateString('en-IN', { weekday: 'short' }) : 'Today', num: d.getDate(), items: items.filter((i) => i.on && daysLeft(i.on) === n) }
  })
  const after = items.filter((i) => i.on && daysLeft(i.on) > 6).length
  const Chip = ({ i, warn }: { i: Item; warn?: boolean }) => (
    <Link to={i.to} title={`${i.customer}: ${i.what}`} className={cn('block truncate rounded-md px-2 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50', warn ? 'bg-warn-soft text-warn' : 'bg-secondary hover:bg-accent')}>{i.tag}</Link>
  )
  return (
    <section className="max-lg:hidden" aria-label="Due this week">
      <div className="grid grid-cols-8 divide-x overflow-hidden rounded-lg border bg-card">
        <div className="grid min-h-32 content-start gap-1.5 p-3">
          <p className="mb-1 text-sm text-muted-foreground">Late</p>
          {late.slice(0, 3).map((i) => <Chip key={i.key} i={i} warn />)}
          {late.length > 3 && <p className="text-sm text-muted-foreground">{late.length - 3} more</p>}
        </div>
        {days.map((d) => (
          <div key={d.n} className={cn('grid min-h-32 content-start gap-1.5 p-3', d.n === 0 && 'bg-muted')}>
            <p className="mb-1 flex justify-between text-sm text-muted-foreground"><span className={d.n === 0 ? 'font-medium text-foreground' : ''}>{d.name}</span><span>{d.num}</span></p>
            {d.items.slice(0, 3).map((i) => <Chip key={i.key} i={i} warn={d.n === 0} />)}
            {d.items.length > 3 && <p className="text-sm text-muted-foreground">{d.items.length - 3} more</p>}
          </div>
        ))}
      </div>
      {after > 0 && <p className="mt-2 text-sm text-muted-foreground">{after} due later</p>}
    </section>
  )
}
