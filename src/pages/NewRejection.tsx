import { FileText } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Act, Field, Loading, Page, Pick } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { readDocument } from '@/lib/files'
import { useAction, useData, useOrg } from '@/lib/hooks'
import { api, db, must } from '@/lib/supabase'
import { track } from '@/lib/track'

const NEW = 'new'

export default function NewRejection() {
  const org = useOrg()
  const go = useNavigate()
  const [params] = useSearchParams()
  const { busy, go: run } = useAction()
  const [customer, setCustomer] = useState(params.get('customer') ?? '')
  const [name, setName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState('')
  const [over, setOver] = useState(false)
  const { data, error, refresh } = useData(async () => must(await db.from('customers').select('id, name').eq('is_sample', false).order('name')), [])
  if (!data) return <Loading error={error} retry={refresh} />
  const chosen = customer || (data.length ? '' : NEW)

  const save = (e: FormEvent) => {
    e.preventDefault()
    run('save', async () => {
      if (!chosen) throw new Error('Choose the customer')
      if (!file && !text.trim()) throw new Error('Add the rejection file or paste its text')
      if (file && file.size > 10_485_760) throw new Error('The file is larger than 10 MB')
      const doc = file ? await readDocument(file) : { text: text.trim(), images: [] }
      let customer_id = chosen
      if (chosen === NEW) {
        customer_id = must(await db.from('customers').insert({ org_id: org.id, name: name.trim() }).select('id').single()).id
        track('customer_added', { is_sample: false })
        setCustomer(customer_id)
        await refresh()
      }
      const c = must(await db.from('cases').insert({ org_id: org.id, customer_id, source_text: doc.text || null }).select('id').single())
      if (file) {
        const path = `${org.id}/${c.id}/${crypto.randomUUID()}.${file.name.split('.').pop()?.replace(/\W/g, '') || 'file'}`
        must(await db.storage.from('case-files').upload(path, file, { contentType: file.type }))
        must(await db.from('case_files').insert({ org_id: org.id, case_id: c.id, path, name: file.name.slice(0, 200), mime: file.type, size: file.size }))
      }
      await api('extract', { case_id: c.id, images: doc.images })
      go(`/app/rejections/${c.id}`, { replace: true })
    })
  }

  return (
    <Page title="Add rejection">
      <form onSubmit={save} className="grid max-w-xl gap-6">
        <Field label="Customer">
          {(id) => <Pick id={id} value={chosen} onChange={setCustomer} placeholder="Choose" options={{ ...Object.fromEntries(data.map((c) => [c.id, c.name])), [NEW]: 'New customer' }} />}
        </Field>
        {chosen === NEW && <Field label="Customer name">{(id) => <Input id={id} required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} />}</Field>}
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
        {!file && <Field label="Or paste the email">{(id) => <Textarea id={id} className="max-h-80 min-h-36" maxLength={60000} value={text} onChange={(e) => setText(e.target.value)} />}</Field>}
        <Act type="submit" busy={!!busy} className="justify-self-start">Read the rejection</Act>
      </form>
    </Page>
  )
}
