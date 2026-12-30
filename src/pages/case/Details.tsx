import { Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'
import { DateField } from '@/components/DateField'
import { Act, Field } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { openFile, useAction } from '@/lib/hooks'
import { api, db, must } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { StepProps } from './Case'

const FIELDS = [
  ['defect', 'Defect'], ['part_name', 'Part'], ['part_number', 'Part number'], ['lot_number', 'Lot'],
  ['qty_sent', 'Pieces sent'], ['qty_rejected', 'Pieces rejected'], ['rejected_on', 'Rejected on'], ['reply_due', 'Reply by'],
] as const

export default function Details({ d, refresh, to, onDelete }: StepProps & { onDelete: () => void }) {
  const { busy, go } = useAction()
  const [v, setV] = useState(() => Object.fromEntries(FIELDS.map(([k]) => [k, String(d.c[k] ?? '')])))
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [removing, setRemoving] = useState(false)
  const [notice, setNotice] = useState(false)
  const first = d.c.status === 'details', locked = d.c.status === 'approved'
  const unclear = d.c.unclear_fields.filter((f) => !checked.has(f))

  const nothing = first && d.c.extracted_by && FIELDS.every(([k]) => d.c[k] == null)

  const store = async (more = {}) => {
    const values = Object.fromEntries(FIELDS.map(([k]) => [k, v[k].trim() === '' ? null : k.startsWith('qty') ? Number(v[k]) : v[k].trim()]))
    must(await db.from('cases').update({ ...values, ...more }).eq('id', d.c.id))
  }
  /** Keeps half-filled details for later. The defect is needed only to go on to the questions. */
  const keep = () => go('keep', async () => { await store({ unclear_fields: unclear }); await refresh(); toast.success('Saved') })
  const save = (e: FormEvent) => {
    e.preventDefault()
    go('save', async () => {
      await store()
      if (first) await api('plan', { case_id: d.c.id })
      await refresh()
      if (first) to('questions')
      else toast.success('Saved')
    })
  }
  const open = (path: string) => go('open', () => openFile(path))

  return (
    <form onSubmit={save}>
      {nothing && <p className="mb-6">Setu found no details in this notice. Fill in what you know.</p>}
      {first && d.c.source_text && !d.c.defect && (
        <section aria-label="Customer’s message" className="mb-6 rounded-lg border bg-card">
          <h2 className="border-b px-4 py-2.5 text-sm font-medium">Customer’s message</h2>
          <p tabIndex={0} className="max-h-48 overflow-y-auto px-4 py-3 break-words whitespace-pre-wrap">{d.c.source_text}</p>
        </section>
      )}
      <fieldset disabled={locked} className="grid gap-x-6 gap-y-5 sm:grid-cols-6">
        {FIELDS.map(([k, label]) => {
          const warn = first && unclear.includes(k)
          const set = (value: string) => { setV((now) => ({ ...now, [k]: value })); setChecked((now) => new Set(now).add(k)) }
          const props = { 'data-field': k, className: warn ? 'border-warn' : '' }
          const type = (e: { target: { value: string } }) => set(k.startsWith('qty') ? e.target.value.replace(/\D/g, '').slice(0, 9) : e.target.value)
          // The note keeps its line after the field is corrected, so the fields below stay where they are.
          const note = warn ? (v[k] ? 'Check this one' : 'Not found in the notice') : first && d.c.unclear_fields.includes(k) ? '\u00a0' : undefined
          return (
            <Field key={k} label={label} warn note={note} className={k === 'defect' ? 'sm:col-span-6' : k.startsWith('part') || k === 'lot_number' ? 'sm:col-span-2' : 'sm:col-span-3'}>
              {(id) => k === 'defect'
                ? <Textarea id={id} required maxLength={300} value={v[k]} onChange={type} {...props} className={cn('field-sizing-fixed h-20 resize-none', props.className)} />
                : k === 'rejected_on' || k === 'reply_due'
                  ? <DateField id={id} value={v[k]} onChange={set} {...props} />
                  // Not type="number": scrolling over a selected number box changes the number.
                  : <Input id={id} value={v[k]} onChange={type} {...props} inputMode={k.startsWith('qty') ? 'numeric' : undefined} maxLength={300} />}
            </Field>
          )
        })}
      </fieldset>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        {!locked && <Act type="submit" busy={busy === 'save'}>{first ? 'Details are right' : 'Save'}</Act>}
        {first && <Act type="button" variant="outline" busy={busy === 'keep'} onClick={keep}>Save</Act>}
        {d.files.map((f) => <Button key={f.id} type="button" variant="outline" onClick={() => open(f.path)}>Open the file</Button>)}
        {(d.files.length > 0 || d.c.source_text) && <Button type="button" variant="outline" onClick={() => setNotice(true)}>Read the notice</Button>}
        <Button type="button" variant="ghost" className="text-destructive hover:text-destructive sm:ml-auto" onClick={() => setRemoving(true)}><Trash2 aria-hidden />Delete rejection</Button>
      </div>
      <Dialog open={notice} onOpenChange={setNotice}>
        <DialogContent className="max-h-[80dvh] overflow-y-auto sm:max-w-xl">
          <DialogTitle className="text-lg font-semibold">Customer’s notice</DialogTitle>
          <p className="whitespace-pre-wrap">{d.c.source_text || 'Setu could not find any text in this file. Use “Open the file” to see it.'}</p>
        </DialogContent>
      </Dialog>
      <Dialog open={removing} onOpenChange={setRemoving}>
        <DialogContent>
          <DialogTitle className="text-lg font-semibold">Delete this rejection?</DialogTitle>
          <DialogDescription className="text-base">Its files, answers and replies are deleted too. This can’t be undone.</DialogDescription>
          <div className="mt-2 flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setRemoving(false)}>Keep it</Button>
            <Act type="button" variant="destructive" busy={busy === 'delete'} onClick={() => go('delete', async () => { await api('delete_case', { case_id: d.c.id }); onDelete() })}>Delete</Act>
          </div>
        </DialogContent>
      </Dialog>
    </form>
  )
}
