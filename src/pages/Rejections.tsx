import { Link, useSearchParams } from 'react-router-dom'
import { Empty, List, Loading, Page, Row } from '@/components/ui'
import { Network } from '@/components/Network'
import { type Account, Workflow } from '@/components/Workflow'
import { buttonVariants } from '@/components/ui/button'
import { caseTitle, due, lower, stage } from '@/lib/format'
import { useData } from '@/lib/hooks'
import { db, must } from '@/lib/supabase'
import type { Case, Invite } from '@/lib/types'
import { cn } from '@/lib/utils'

type Full = Case & { invites: Invite[]; customers: { name: string } }

const VIEWS = [['', 'List'], ['workflow', 'Workflow']]

export default function Rejections() {
  const [params, setParams] = useSearchParams()
  const view = VIEWS.find(([v]) => v === params.get('view'))?.[0] ?? ''
  return (
    <Page title="Rejections" action={<Link to="/app/rejections/new" className={buttonVariants()}>Add rejection</Link>}>
      <nav className="mb-8 flex gap-6 border-b" aria-label="View">
        {VIEWS.map(([v, label]) => (
          <button key={v} aria-current={v === view ? 'page' : undefined} onClick={() => setParams(v ? { view: v } : {}, { replace: true })}
            className={cn('-mb-px border-b-2 border-transparent py-2.5 text-muted-foreground transition-colors hover:text-foreground', v === view && 'border-primary font-semibold text-foreground')}>{label}</button>
        ))}
      </nav>
      {view ? <Board /> : <Listed />}
    </Page>
  )
}

function Board() {
  const { data, error, refresh } = useData(async () => must(await db.from('customers').select('id, name, cases(*, invites(*), questions(topic, status, parent_id)), promises(*)')) as unknown as Account[], [])
  return data ? <><Network accounts={data} /><Workflow accounts={data} /></> : <Loading error={error} retry={refresh} />
}

function Listed() {
  const { data, error, refresh } = useData(async () =>
    must(await db.from('cases').select('*, invites(*), customers(name)').order('reply_due', { nullsFirst: false }).order('created_at', { ascending: false })) as Full[], [])
  const row = (c: Full) => {
    const d = due(c.reply_due), open = c.status !== 'approved'
    return <Row key={c.id} to={`/app/rejections/${c.id}`} title={caseTitle(c)} note={`${c.customers.name}: ${lower(stage(c, c.invites))}`} right={open ? d.text : undefined} alert={open && d.late ? d.text : undefined} />
  }
  const open = data?.filter((c) => c.status !== 'approved') ?? [], done = data?.filter((c) => c.status === 'approved') ?? []
  return (
    <>
      {!data ? <Loading error={error} retry={refresh} /> : !data.length ? <Empty title="No rejections" /> : (
        <>
          {open.length ? <List>{open.map(row)}</List> : <Empty title="Every rejection has an approved reply" />}
          {done.length > 0 && <><h2 className="mt-10 mb-3 text-lg font-semibold">Replied</h2><List>{done.map(row)}</List></>}
        </>
      )}
    </>
  )
}
