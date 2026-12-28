import { type FormEvent, useState } from 'react'
import { Act, Empty, Field, Loading, Page, Pick } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAction, useData, useOrg } from '@/lib/hooks'
import { db, must } from '@/lib/supabase'
import { type Lang, LANGS, type Person } from '@/lib/types'

export default function People() {
  const [open, setOpen] = useState<Person | 'new' | null>(null)
  const { data, error, refresh } = useData(async () => must(await db.from('operators').select('*').order('name')) as Person[], [])
  const done = () => { setOpen(null); refresh() }
  return (
    <Page title="People" action={<Button onClick={() => setOpen('new')}>Add person</Button>}>
      {!data ? <Loading error={error} retry={refresh} /> : data.length ? (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {data.map((p) => (
            <li key={p.id}>
              <button onClick={() => setOpen(p)} className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors outline-none hover:bg-muted focus-visible:bg-muted">
                <span className="flex-1"><span className="block font-medium">{p.name}</span><span className="text-sm text-muted-foreground">{p.phone || 'No phone number'}</span></span>
                <span className="text-sm text-muted-foreground">{LANGS[p.language]}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty title="Add the people who run your machines" />}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>{open && <PersonForm person={open === 'new' ? undefined : open} done={done} />}</DialogContent>
      </Dialog>
    </Page>
  )
}

export function PersonForm({ person, done }: { person?: Person; done: (id?: string) => void }) {
  const org = useOrg()
  const { busy, go } = useAction()
  const [name, setName] = useState(person?.name ?? '')
  const [phone, setPhone] = useState(person?.phone ?? '')
  const [language, setLanguage] = useState<Lang>(person?.language ?? 'hi')
  const save = (e: FormEvent) => {
    e.preventDefault()
    go('save', async () => {
      const v = { name: name.trim(), phone: phone.trim() || null, language }
      const q = person ? db.from('operators').update(v).eq('id', person.id) : db.from('operators').insert({ ...v, org_id: org.id })
      done(must(await q.select('id').single()).id)
    })
  }
  return (
    <form onSubmit={save} className="grid gap-5">
      <DialogTitle className="text-lg font-semibold">{person ? 'Edit person' : 'Add person'}</DialogTitle>
      <Field label="Name">{(id) => <Input id={id} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="WhatsApp number (optional)">{(id) => <Input id={id} type="tel" inputMode="tel" pattern="[+0-9 \-]{10,16}" title="10 digits, or with country code" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
      <Field label="Language">{(id) => <Pick id={id} value={language} onChange={(v) => setLanguage(v as Lang)} options={LANGS} />}</Field>
      <Act type="submit" busy={!!busy}>{person ? 'Save' : 'Add person'}</Act>
    </form>
  )
}
