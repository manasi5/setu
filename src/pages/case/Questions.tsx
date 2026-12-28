import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'
import { encode } from 'uqr'
import { Act, Alert, Field, Pick } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { date, live, reminderDue } from '@/lib/format'
import { useAction, useOrg } from '@/lib/hooks'
import { api, db, must } from '@/lib/supabase'
import type { Invite, Person, Question } from '@/lib/types'
import { PersonForm } from '../People'
import type { StepProps } from './Case'

const ADD = 'add'
const MESSAGE = {
  en: (n: string, w: string) => `Hello ${n}, ${w} needs to know what happened on one lot. Please answer a few short questions. You can speak your answers:`,
  hi: (n: string, w: string) => `नमस्ते ${n}, ${w} को एक लॉट के बारे में जानना है। कृपया कुछ छोटे सवालों के जवाब दें। बोलकर भी बता सकते हैं:`,
  mr: (n: string, w: string) => `नमस्कार ${n}, ${w} ला एका लॉटबद्दल माहिती हवी आहे. कृपया काही छोट्या प्रश्नांची उत्तरं द्या. बोलूनही सांगू शकता:`,
}

export default function Questions({ d, refresh, to }: StepProps) {
  const org = useOrg()
  const { busy, go } = useAction()
  const [person, setPerson] = useState('')
  const [adding, setAdding] = useState(false)
  const [edit, setEdit] = useState<Question | 'new' | null>(null)
  const [ready, setReady] = useState<{ url: string; person: Person } | null>(null)
  const locked = d.c.status === 'approved'
  const main = d.questions.filter((q) => !q.parent_id)
  const invites = d.invites.filter((i) => !i.revoked_at)

  const share = (link: string, p: Person) => setReady({ url: `${location.origin}/o/${link}`, person: p })
  const create = () => go('create', async () => {
    const p = d.people.find((x) => x.id === person)
    if (!p) throw new Error('Choose who to ask')
    const { link } = await api<{ link: string }>('invite', { case_id: d.c.id, operator_id: p.id })
    await refresh()
    setPerson('')
    share(link, p)
  })
  const again = (i: Invite, remind: boolean) => go(i.id, async () => {
    const { link } = await api<{ link: string }>('link', { invite_id: i.id, remind })
    await refresh()
    share(link, d.people.find((p) => p.id === i.operator_id)!)
  })
  const state = (i: Invite) =>
    i.answered_at ? `Answered ${date(i.answered_at)}` : !live(i) ? 'Link expired' : i.opened_at ? 'Opened, not finished' : 'Not opened yet'

  return (
    <div className="grid gap-10">
      <section>
        <ul className="divide-y rounded-lg border bg-card">
          {main.map((q) => (
            <li key={q.id} className="flex min-h-14 items-center gap-4 px-4 py-3">
              <span className="flex-1">{q.text_en}</span>
              {q.status === 'open' && !locked && <Button variant="ghost" size="sm" onClick={() => setEdit(q)}>Edit</Button>}
            </li>
          ))}
        </ul>
        {!locked && <Button variant="outline" className="mt-3" onClick={() => setEdit('new')}>Add question</Button>}
      </section>

      {invites.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Asked</h2>
          <ul className="divide-y rounded-lg border bg-card">
            {invites.map((i) => {
              const late = reminderDue(i), out = i.reminder_count >= 2
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <span className="min-w-40 flex-1">
                    <span className="block font-medium">{d.people.find((p) => p.id === i.operator_id)?.name}</span>
                    <span className="text-sm text-muted-foreground">{state(i)}{!i.answered_at && i.reminder_count > 0 && `, ${i.reminder_count} ${i.reminder_count === 1 ? 'reminder' : 'reminders'} sent`}</span>
                  </span>
                  {late && <Alert>{out ? 'Call or ask someone else' : 'Reminder due'}</Alert>}
                  {i.answered_at ? <Button variant="outline" size="sm" onClick={() => to('answers')}>See answers</Button>
                    : live(i) && !locked && <Act variant="outline" size="sm" busy={busy === i.id} onClick={() => again(i, late && !out)}>{late && !out ? 'Send reminder' : 'Share link'}</Act>}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {!locked && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">{invites.length ? 'Ask someone else' : 'Who ran this job?'}</h2>
          <div className="flex max-w-xl gap-3">
            <Pick value={person} onChange={(v) => (v === ADD ? setAdding(true) : setPerson(v))} placeholder="Choose a person"
              options={{ ...Object.fromEntries(d.people.map((p) => [p.id, p.name])), [ADD]: 'Add a person' }} />
            <Act variant={invites.length ? 'outline' : 'default'} busy={busy === 'create'} onClick={create}>Create link</Act>
          </div>
        </section>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent><PersonForm done={async (id) => { await refresh(); if (id) setPerson(id); setAdding(false) }} /></DialogContent>
      </Dialog>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>{edit && <QuestionForm q={edit === 'new' ? undefined : edit} caseId={d.c.id} done={async () => { await refresh(); setEdit(null) }} />}</DialogContent>
      </Dialog>
      <Dialog open={!!ready} onOpenChange={(o) => !o && setReady(null)}>
        <DialogContent>{ready && <Share {...ready} workshop={org.name} />}</DialogContent>
      </Dialog>
    </div>
  )
}

function Share({ url, person, workshop }: { url: string; person: Person; workshop: string }) {
  const digits = (person.phone ?? '').replace(/\D/g, '')
  const to = digits.length === 10 ? `91${digits}` : digits
  const text = `${MESSAGE[person.language](person.name, workshop)}\n${url}`
  return (
    <div className="grid gap-4">
      <DialogTitle className="text-lg font-semibold">Send this link to {person.name}</DialogTitle>
      <div className="grid justify-items-center gap-2">
        <QrCode text={url} label={`QR code for ${person.name}`} />
        <p className="text-center text-sm text-muted-foreground">Scan with a phone camera, or send the link</p>
      </div>
      <Input readOnly aria-label="Link" value={url} onFocus={(e) => e.target.select()} />
      <div className="grid gap-3">
        <Button nativeButton={false} render={<a href={`https://wa.me/${to}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" />}>Open WhatsApp</Button>
        <Button variant="outline" onClick={() => navigator.clipboard.writeText(text).then(() => toast.success('Copied'), () => toast.error('Select the link and copy it'))}>Copy message</Button>
      </div>
      <p className="text-sm text-muted-foreground">Works for 7 days. Anyone with the link can answer.</p>
    </div>
  )
}

/** Always black on white with a clear edge, so phone cameras can read it. */
function QrCode({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { border: 4 })
  const path = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('')
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="size-52 rounded-lg bg-white">
      <path d={path} fill="#000" />
    </svg>
  )
}

function QuestionForm({ q, caseId, done }: { q?: Question; caseId: string; done: () => Promise<void> }) {
  const { busy, go } = useAction()
  const [text, setText] = useState(q?.text_en ?? '')
  const save = (e: FormEvent) => {
    e.preventDefault()
    go('save', async () => {
      const r = await api<{ translated: boolean }>('save_question', { case_id: caseId, question_id: q?.id, text })
      if (!r.translated) toast('Saved without translation. The operator will see it as you wrote it.')
      await done()
    })
  }
  return (
    <form onSubmit={save} className="grid gap-5">
      <DialogTitle className="text-lg font-semibold">{q ? 'Edit question' : 'Add question'}</DialogTitle>
      <Field label="Question">{(id) => <Input id={id} required minLength={3} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
      <div className="flex gap-3">
        <Act type="submit" className="flex-1" busy={busy === 'save'}>Save</Act>
        {q && <Act type="button" variant="destructive" busy={busy === 'delete'} onClick={() => go('delete', async () => { must(await db.from('questions').delete().eq('id', q.id)); await done() })}>Delete</Act>}
      </div>
    </form>
  )
}
