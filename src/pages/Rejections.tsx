import { Link } from 'react-router-dom'
import { Empty, List, Loading, Page, Row } from '@/components/ui'
import { buttonVariants } from '@/components/ui/button'
import { caseTitle, due, lower, stage } from '@/lib/format'
import { useData } from '@/lib/hooks'
import { db, must } from '@/lib/supabase'
import type { Case, Invite } from '@/lib/types'

type Full = Case & { invites: Invite[]; customers: { name: string } }

export default function Rejections() {
  const { data, error, refresh } = useData(async () =>
    must(await db.from('cases').select('*, invites(*), customers(name)').order('reply_due', { nullsFirst: false }).order('created_at', { ascending: false })) as Full[], [])
  const row = (c: Full) => {
    const d = due(c.reply_due), open = c.status !== 'approved'
    return <Row key={c.id} to={`/app/rejections/${c.id}`} title={caseTitle(c)} note={`${c.customers.name}: ${lower(stage(c, c.invites))}`} right={open ? d.text : undefined} alert={open && d.late ? d.text : undefined} />
  }
  const open = data?.filter((c) => c.status !== 'approved') ?? [], done = data?.filter((c) => c.status === 'approved') ?? []
  return (
    <Page title="Rejections" action={<Link to="/app/rejections/new" className={buttonVariants()}>Add rejection</Link>}>
      {!data ? <Loading error={error} retry={refresh} /> : !data.length ? <Empty title="No rejections" /> : (
        <>
          {open.length ? <List>{open.map(row)}</List> : <Empty title="Every rejection has an approved reply" />}
          {done.length > 0 && <><h2 className="mt-10 mb-3 text-lg font-semibold">Replied</h2><List>{done.map(row)}</List></>}
        </>
      )}
    </Page>
  )
}
