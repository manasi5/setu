import { type FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Act, Empty, Field, List, Loading, Page, Row } from '@/components/ui'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { caseTitle, daysLeft, due, lower, stage } from '@/lib/format'
import { useAction, useData, useOrg } from '@/lib/hooks'
import { db, must } from '@/lib/supabase'
import { track } from '@/lib/track'
import type { Case, Customer, Invite, Promise_ } from '@/lib/types'

type Full = Customer & { cases: (Case & { invites: Invite[] })[]; promises: Promise_[] }

/** What matters most about a customer right now: the nearest open rejection, or else the nearest promise. */
function headline(c: Full) {
  const open = c.cases.filter((x) => x.status !== 'approved').sort((a, b) => (a.reply_due ?? '9').localeCompare(b.reply_due ?? '9'))
  if (open.length) {
    const d = due(open[0].reply_due)
    const more = open.length > 1 ? `, and ${open.length - 1} more` : ''
    return { sort: open[0].reply_due ?? '8', note: `${caseTitle(open[0])}${more}: ${lower(stage(open[0], open[0].invites))}`, right: d.text, alert: d.late ? d.text : undefined }
  }
  const p = c.promises.filter((x) => !x.done_at).sort((a, b) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9'))[0]
  if (p) {
    const late = !!p.due_on && daysLeft(p.due_on) < 0
    return { sort: p.due_on ?? '8', note: `Promised: ${p.text}`, right: undefined, alert: late ? 'Promise late' : undefined }
  }
  return { sort: '9', note: 'Nothing open', right: undefined, alert: undefined }
}

export default function Customers() {
  const [adding, setAdding] = useState(false)
  const { data, error, refresh } = useData(async () => {
    const rows = must(await db.from('customers').select('*, cases(*, invites(*)), promises(*)').order('name')) as Full[]
    return rows.map((c) => ({ ...c, ...headline(c) })).sort((a, b) => a.sort.localeCompare(b.sort) || a.name.localeCompare(b.name))
  }, [])
  return (
    <Page title="Customers" action={<Button onClick={() => setAdding(true)}>Add customer</Button>}>
      {!data ? <Loading error={error} retry={refresh} /> : data.length ? (
        <List>{data.map((c) => <Row key={c.id} to={`/app/customers/${c.id}`} title={c.name} note={c.note} right={c.right} alert={c.alert} />)}</List>
      ) : (
        <Empty title="No customers yet"><Link to="/app/rejections/new" className={buttonVariants({ variant: 'outline' })}>Add a rejection</Link></Empty>
      )}
      <Dialog open={adding} onOpenChange={setAdding}><DialogContent><AddCustomer /></DialogContent></Dialog>
    </Page>
  )
}

function AddCustomer() {
  const org = useOrg()
  const go = useNavigate()
  const { busy, go: run } = useAction()
  const [v, setV] = useState({ name: '', contact_name: '', contact_email: '' })
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const save = (e: FormEvent) => {
    e.preventDefault()
    run('save', async () => {
      const c = must(await db.from('customers').insert({ ...v, org_id: org.id }).select('id').single())
      track('customer_added', { is_sample: false })
      go(`/app/customers/${c.id}`)
    })
  }
  return (
    <form onSubmit={save} className="grid gap-5">
      <DialogTitle className="text-lg font-semibold">Add customer</DialogTitle>
      <Field label="Company">{(id) => <Input id={id} required maxLength={160} value={v.name} onChange={set('name')} />}</Field>
      <Field label="Contact person (optional)">{(id) => <Input id={id} value={v.contact_name} onChange={set('contact_name')} />}</Field>
      <Field label="Contact email (optional)">{(id) => <Input id={id} type="email" value={v.contact_email} onChange={set('contact_email')} />}</Field>
      <Act type="submit" busy={!!busy}>Add customer</Act>
    </form>
  )
}
