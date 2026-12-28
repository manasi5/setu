import { type FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { DateField } from '@/components/DateField'
import { Act, Alert } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { date } from '@/lib/format'
import { useAction, useOrg } from '@/lib/hooks'
import { buildReply, downloadReply, replyText } from '@/lib/reply'
import { db, must } from '@/lib/supabase'
import { track } from '@/lib/track'
import { type Section, SECTIONS, type Statement } from '@/lib/types'
import type { StepProps } from './Case'

export default function ReplyStep({ d, refresh, to }: StepProps) {
  const { busy, go } = useAction()
  const reply = d.replies.at(-1)!
  const [list, setList] = useState<Statement[]>(reply.statements)
  const [editing, setEditing] = useState<string | null>(null)
  const open = list.filter((s) => s.status === 'not_confirmed').length

  const save = async (next: Statement[]) => {
    const r = must(await db.from('replies').update({ statements: next }).eq('id', reply.id).select('statements').single())
    setList(r.statements)
    setEditing(null)
  }
  const change = (s: Statement, patch: Partial<Statement> | null) => go(s.id, () =>
    save(patch ? list.map((x) => (x.id === s.id ? { ...x, ...patch } : x)) : list.filter((x) => x.id !== s.id)))
  const add = (section: Section) => {
    const s: Statement = { id: crypto.randomUUID(), section, text: '', evidence_ids: [], status: 'owner' }
    setList([...list, s])
    setEditing(s.id)
  }
  const approve = () => go('approve', async () => {
    must(await db.rpc('approve_reply', { reply: reply.id }))
    track('reply_approved', { is_sample: d.c.is_sample, not_confirmed: open, hours: Math.round((Date.now() - +new Date(d.c.created_at)) / 3_600_000) }, d.c.id)
    await refresh()
  })

  if (reply.approved_at) return <Approved {...{ d, refresh, to }} />

  return (
    <div className="grid gap-8">
      {(Object.keys(SECTIONS) as Section[]).map((k) => (
        <section key={k}>
          <h2 className="mb-2 text-lg font-semibold">{SECTIONS[k]}</h2>
          <ul className="divide-y rounded-lg border bg-card">
            {list.filter((s) => s.section === k).map((s) => editing === s.id ? (
              <Editor key={s.id} s={s} busy={busy === s.id} save={(text) => change(s, { text, status: 'owner', evidence_ids: [] })}
                cancel={() => { setEditing(null); if (!s.text) setList(list.filter((x) => x.id !== s.id)) }} />
            ) : (
              <li key={s.id} className="grid gap-2 px-4 py-4">
                <p>{s.text}</p>
                <Sources s={s} d={d} />
                <div className="flex min-h-9 flex-wrap items-center gap-2">
                  <span className="mr-auto">{s.status === 'not_confirmed' && <Alert>Not confirmed</Alert>}</span>
                  <Button size="sm" variant="ghost" disabled={!!busy || !!editing} onClick={() => setEditing(s.id)}>Edit</Button>
                  {k !== 'problem' && <Button size="sm" variant="ghost" disabled={!!busy || !!editing} onClick={() => change(s, null)}>Remove</Button>}
                  {s.status === 'not_confirmed' && s.evidence_ids.length > 0 && <Act size="sm" variant="outline" busy={busy === s.id} disabled={!!editing} onClick={() => change(s, { status: 'owner' })}>I confirm this</Act>}
                </div>
              </li>
            ))}
            {k !== 'problem' && <li className="px-2 py-1.5"><Button size="sm" variant="ghost" disabled={!!editing} onClick={() => add(k)}>Add a point</Button></li>}
          </ul>
        </section>
      ))}
      <div className="flex flex-wrap items-center gap-4">
        <Act busy={busy === 'approve'} disabled={!!editing} onClick={approve}>Approve reply</Act>
        {open > 0 && <p className="text-muted-foreground">{open} {open === 1 ? 'point' : 'points'} will say “Not confirmed yet”.</p>}
      </div>
    </div>
  )
}

/** The operator's own words behind a point, one tap away. */
function Sources({ s, d }: { s: Statement; d: StepProps['d'] }) {
  const list = d.evidence.filter((e) => s.evidence_ids.includes(e.id))
  if (!list.length) return null
  return (
    <details className="text-sm text-muted-foreground">
      <summary className="w-fit cursor-pointer underline-offset-4 hover:underline">Based on {list.length === 1 ? '1 answer' : `${list.length} answers`}</summary>
      {list.map((e) => <p key={e.id} className="mt-2">{d.questions.find((q) => q.id === e.question_id)?.text_en} <span className="text-foreground">{e.text_en}</span></p>)}
    </details>
  )
}

function Editor({ s, busy, save, cancel }: { s: Statement; busy: boolean; save: (t: string) => void; cancel: () => void }) {
  const [text, setText] = useState(s.text)
  return (
    <li className="grid gap-3 px-4 py-4">
      <Textarea autoFocus aria-label="Point" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex items-center gap-3">
        <Act size="sm" busy={busy} disabled={!text.trim()} onClick={() => save(text.trim())}>Save</Act>
        <Button size="sm" variant="ghost" onClick={cancel}>Cancel</Button>
      </div>
    </li>
  )
}

function Approved({ d, refresh, to }: StepProps) {
  const org = useOrg()
  const { busy, go } = useAction()
  const [promise, setPromise] = useState('')
  const [by, setBy] = useState('')
  const reply = d.replies.at(-1)!
  const built = buildReply(reply, d.c, d.evidence, org.name)

  const got = (format: string) => track('reply_downloaded', { is_sample: d.c.is_sample, format }, d.c.id)
  const download = () => go('file', async () => { await downloadReply(built, `Reply ${d.c.lot_number ?? d.c.part_name ?? 'rejection'}`); got('docx') })
  const copy = () => go('copy', async () => { await navigator.clipboard.writeText(replyText(built)); got('copy'); toast.success('Copied') })
  const keep = (e: FormEvent) => {
    e.preventDefault()
    go('promise', async () => {
      must(await db.from('promises').insert({ org_id: org.id, customer_id: d.c.customer_id, case_id: d.c.id, text: promise, due_on: by || null }))
      setPromise(''); setBy('')
      toast.success('Added to the customer’s page')
    })
  }
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <Act busy={busy === 'file'} onClick={download}>Download Word file</Act>
        <Act variant="outline" busy={busy === 'copy'} onClick={copy}>Copy for email</Act>
        <Act variant="ghost" className="sm:ml-auto" busy={busy === 'reopen'} onClick={() => go('reopen', async () => { must(await db.rpc('reopen_case', { target: d.c.id })); await refresh(); to('answers') })}>Change the reply</Act>
      </div>
      <article className="rounded-lg border bg-card p-6 sm:p-10">
        <p className="text-muted-foreground">Approved {date(reply.approved_at)}</p>
        <h2 className="mt-1 text-xl font-semibold">{built.subject}</h2>
        {built.sections.map((s) => (
          <section key={s.heading} className="mt-6">
            <h3 className="font-semibold">{s.heading}</h3>
            {s.points.map((p) => <p key={p} className="mt-1.5">{p}</p>)}
          </section>
        ))}
        {built.sources.length > 0 && (
          <section className="mt-6 text-sm text-muted-foreground"><h3 className="font-semibold">Records</h3>{built.sources.map((s) => <p key={s} className="mt-1">{s}</p>)}</section>
        )}
      </article>
      <form onSubmit={keep}>
        <h2 className="mb-3 text-lg font-semibold">Did you promise the customer anything?</h2>
        <div className="flex flex-wrap gap-3">
          <Input className="min-w-56 flex-1" aria-label="Promise" placeholder="For example, change the insert every 1,000 pieces" required minLength={3} maxLength={400} value={promise} onChange={(e) => setPromise(e.target.value)} />
          <DateField className="w-44" aria-label="Promise date" value={by} onChange={setBy} />
          <Act type="submit" variant="outline" busy={busy === 'promise'}>Add promise</Act>
        </div>
      </form>
      <Link to={`/app/customers/${d.c.customer_id}`} className="w-fit underline underline-offset-4">Go to {d.c.customers.name}</Link>
    </div>
  )
}
