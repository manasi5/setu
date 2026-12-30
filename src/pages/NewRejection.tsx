import { Building2, FileText, Plus } from 'lucide-react'
import { type FormEvent, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Act, Field, Loading, Page, Pick } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { readDocument } from '@/lib/files'
import { useAction, useData, useOrg } from '@/lib/hooks'
import { api, db, must } from '@/lib/supabase'
import { track } from '@/lib/track'
import { cn } from '@/lib/utils'

export default function NewRejection() {
  const org = useOrg()
  const go = useNavigate()
  const [params] = useSearchParams()
  const { busy, go: run } = useAction()
  const from = params.get('customer')
  const [customer, setCustomer] = useState(from ?? '')
  const [picked, setPicked] = useState<'existing' | 'new'>()
  const [who, setWho] = useState({ name: '', contact_name: '', contact_email: '' })
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState('')
  const [over, setOver] = useState(false)
  const made = useRef<{ id: string; for: string }>(undefined)
  const { data, error, refresh } = useData(async () => must(await db.from('customers').select('id, name').eq('is_sample', false).order('name')), [])
  if (!data) return <Loading error={error} retry={refresh} />
  const kind = picked ?? (data.length ? 'existing' : 'new')
  const type = (k: keyof typeof who) => (e: { target: { value: string } }) => setWho((w) => ({ ...w, [k]: e.target.value }))

  const save = (e: FormEvent) => {
    e.preventDefault()
    const read = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value !== 'save'
    run(read ? 'read' : 'save', async () => {
      if (kind === 'existing' && !customer) throw new Error('Choose the customer')
      if (file && file.size > 10_485_760) throw new Error('The file is larger than 10 MB')
      const doc = !file ? { text: text.trim(), images: [] }
        : await readDocument(file).catch((x) => { if (read) throw x; return { text: '', images: [] } }) // saving keeps a file that cannot be read
      let customer_id = customer
      if (kind === 'new') {
        customer_id = must(await db.from('customers').insert({ org_id: org.id, name: who.name.trim(), contact_name: who.contact_name.trim() || null, contact_email: who.contact_email.trim() || null }).select('id').single()).id
        track('customer_added', { is_sample: false })
        setCustomer(customer_id); setPicked('existing') // if a later step fails, trying again must not add them twice
        await refresh()
      }
      // If the upload below failed last time, the rejection is already there: use it again, or replace it if the form has changed.
      const same = `${customer_id}\n${doc.text}`
      if (made.current && made.current.for !== same) { await api('delete_case', { case_id: made.current.id }); made.current = undefined }
      made.current ??= { id: must(await db.from('cases').insert({ org_id: org.id, customer_id, source_text: doc.text || null }).select('id').single()).id, for: same }
      const c = made.current
      if (file) {
        const path = `${org.id}/${c.id}/${crypto.randomUUID()}.${file.name.split('.').pop()?.replace(/\W/g, '') || 'file'}`
        must(await db.storage.from('case-files').upload(path, file, { contentType: file.type }))
        must(await db.from('case_files').insert({ org_id: org.id, case_id: c.id, path, name: file.name.slice(0, 200), mime: file.type, size: file.size }))
      }
      // A file or text always fills in the details; with neither, the person types them. It is saved by now. If reading fails, open it to fill in by hand; staying here would add it twice.
      if (doc.text || doc.images.length) await api('extract', { case_id: c.id, images: doc.images }).catch(() => toast.error('Saved, but Setu could not read it. Fill in the details yourself.'))
      if (!read) toast.success('Saved')
      go(`/app/rejections/${c.id}`, { replace: true })
    })
  }

  return (
    <Page title="Add rejection" back={from ? { to: `/app/customers/${from}`, label: 'Customer' } : { to: '/app/rejections', label: 'Rejections' }}>
      <form onSubmit={save} className="grid max-w-xl gap-6">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Who rejected the lot?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {([['existing', 'Existing customer', data.length ? 'Choose from your list' : 'None added yet', Building2], ['new', 'New customer', 'Add their details now', Plus]] as const).map(([k, label, note, Icon]) => {
              const off = k === 'existing' && !data.length
              return (
                <label key={k} className={cn('flex items-center gap-3 rounded-lg border bg-card p-4 transition-colors focus-within:ring-3 focus-within:ring-ring/50', kind === k && 'border-signal bg-muted', off ? 'opacity-50' : 'cursor-pointer hover:bg-muted')}>
                  <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span><span className="block text-sm text-muted-foreground">{note}</span></span>
                  <input type="radio" name="kind" value={k} aria-label={label} className="size-4 accent-signal" checked={kind === k} disabled={off} onChange={() => setPicked(k)} />
                </label>
              )
            })}
          </div>
        </fieldset>
        {kind === 'existing' ? (
          <Field label="Customer">{(id) => <Pick id={id} value={customer} onChange={setCustomer} placeholder="Choose" options={Object.fromEntries(data.map((c) => [c.id, c.name]))} />}</Field>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Customer name" className="sm:col-span-2">{(id) => <Input id={id} required maxLength={160} value={who.name} onChange={type('name')} />}</Field>
            <Field label="Contact person (optional)">{(id) => <Input id={id} maxLength={160} value={who.contact_name} onChange={type('contact_name')} />}</Field>
            <Field label="Contact email (optional)">{(id) => <Input id={id} type="email" value={who.contact_email} onChange={type('contact_email')} />}</Field>
          </div>
        )}
        {file ? (
          <div className="flex h-32 items-center gap-3 rounded-lg border bg-card px-4">
            <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setFile(null)}>Remove</Button>
          </div>
        ) : (
          <label
            onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]) }}
            className={`grid h-32 cursor-pointer place-content-center rounded-lg border border-dashed border-input text-center transition-colors focus-within:ring-3 focus-within:ring-ring/50 hover:bg-muted ${over ? 'bg-muted' : 'bg-card'}`}>
            <span className="font-medium">Choose the rejection file</span>
            <span className="text-sm text-muted-foreground">PDF or photo, up to 10 MB</span>
            <input type="file" className="sr-only" accept="application/pdf,image/*,text/plain" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
        )}
        {!file && <Field label="Or paste the email">{(id) => <Textarea id={id} className="field-sizing-fixed h-48" maxLength={60000} value={text} onChange={(e) => setText(e.target.value)} />}</Field>}
        <div className="flex flex-wrap gap-3">
          <Act type="submit" busy={busy === 'read'} disabled={!!busy}>{file || text.trim() ? 'Read the rejection' : 'Fill in the details'}</Act>
          <Act type="submit" value="save" variant="outline" busy={busy === 'save'} disabled={!!busy}>Save</Act>
        </div>
      </form>
    </Page>
  )
}
