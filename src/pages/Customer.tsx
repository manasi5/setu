import { type FormEvent, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { DateField } from '@/components/DateField'
import { Act, Alert, List, Loading, Page, Row } from '@/components/ui'
import { Track } from '@/components/Workflow'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { caseTitle, date, daysLeft, due, stage } from '@/lib/format'
import { useAction, useData, useOrg } from '@/lib/hooks'
import { db, must } from '@/lib/supabase'
import { stageOf } from '@/lib/workflow'
import type { Case, Customer as Cust, Invite, Promise_ } from '@/lib/types'

export default function Customer() {
  const { id = '' } = useParams()
  const org = useOrg()
  const { busy, go } = useAction()
  const [text, setText] = useState('')
  const [by, setBy] = useState('')
  const { data, error, refresh } = useData(async () => {
    const c = must(await db.from('customers').select('*, cases(*, invites(*)), promises(*)').eq('id', id).maybeSingle())
    if (!c) throw new Error('Customer not found')
    return c as Cust & { cases: (Case & { invites: Invite[] })[]; promises: Promise_[] }
  }, [id])
  if (!data) return <Loading error={error} retry={refresh} />

  const cases = [...data.cases].sort((a, b) => Number(a.status === 'approved') - Number(b.status === 'approved') || b.created_at.localeCompare(a.created_at))
  const promises = [...data.promises].sort((a, b) => Number(!!a.done_at) - Number(!!b.done_at) || (a.due_on ?? '9').localeCompare(b.due_on ?? '9'))
  const add = (e: FormEvent) => {
    e.preventDefault()
    go('add', async () => {
      must(await db.from('promises').insert({ org_id: org.id, customer_id: id, text, due_on: by || null }))
      setText(''); setBy('')
      await refresh()
    })
  }
  const toggle = (p: Promise_) => go(p.id, async () => {
    must(await db.from('promises').update({ done_at: p.done_at ? null : new Date().toISOString() }).eq('id', p.id))
    await refresh()
  })
  const contact = [data.contact_name, data.contact_email].filter(Boolean).join(', ')

  return (
    <Page title={data.name} back={{ to: '/app/customers', label: 'Customers' }} action={<Link to={`/app/rejections/new?customer=${id}`} className={buttonVariants()}>Add rejection</Link>}>
      {contact && <p className="-mt-4 mb-6 text-muted-foreground">{contact}</p>}
      <h2 className="mb-3 text-lg font-semibold">Rejections</h2>
      {cases.length ? (
        <List>
          {cases.map((c) => {
            const d = due(c.reply_due), open = c.status !== 'approved'
            return <Row key={c.id} to={`/app/rejections/${c.id}`} title={caseTitle(c)} note={stage(c, c.invites)} right={open ? d.text : undefined} alert={open && d.late ? d.text : undefined} extra={<Track stage={stageOf(c, c.invites, data.promises)} />} />
          })}
        </List>
      ) : <p className="text-muted-foreground">None recorded.</p>}

      <h2 className="mt-10 mb-3 text-lg font-semibold">Promises</h2>
      {promises.length > 0 && (
        <ul className="mb-4 divide-y rounded-lg border bg-card">
          {promises.map((p) => (
            <li key={p.id} className="flex items-center gap-4 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className={p.done_at ? 'text-muted-foreground line-through' : ''}>{p.text}</span>
                {p.due_on && !p.done_at && <span className="block text-sm text-muted-foreground">By {date(p.due_on)}</span>}
              </span>
              {!p.done_at && p.due_on && daysLeft(p.due_on) < 0 && <Alert>Late</Alert>}
              <Button variant="outline" size="sm" className="w-24" onClick={() => toggle(p)}>{p.done_at ? 'Undo' : 'Mark done'}</Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-wrap gap-3">
        <Input className="min-w-56 flex-1" aria-label="Promise" placeholder="What did you promise?" required minLength={3} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} />
        <DateField className="w-44" aria-label="Promise date" value={by} onChange={setBy} />
        <Act type="submit" variant="outline" busy={busy === 'add'}>Add promise</Act>
      </form>
    </Page>
  )
}
