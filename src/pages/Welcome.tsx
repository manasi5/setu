import { type FormEvent, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Act, Field, Logo } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAction, useAuth } from '@/lib/hooks'
import { api, db, must } from '@/lib/supabase'
import { track } from '@/lib/track'

export default function Welcome() {
  const { session, org, ready, reload } = useAuth()
  const go = useNavigate()
  const { busy, go: run } = useAction()
  const [name, setName] = useState('')
  const [workshop, setWorkshop] = useState('')
  if (ready && !session) return <Navigate to="/login" replace />

  const save = (e: FormEvent) => {
    e.preventDefault()
    run('save', async () => {
      must(await db.rpc('create_org', { org_name: workshop, person_name: name, ref: sessionStorage.getItem('ref') }))
      await reload()
      track('workshop_added')
    })
  }
  const sample = () => run('sample', async () => {
    const { case_id } = await api<{ case_id: string }>('sample')
    await api('extract', { case_id })
    go(`/app/rejections/${case_id}`)
  })

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col px-4 py-6">
      <Logo />
      <main className="my-auto py-10">
        {!ready ? null : !org ? (
          <form onSubmit={save} className="grid gap-5">
            <h1 className="text-2xl font-semibold">Your workshop</h1>
            <Field label="Workshop name">{(id) => <Input id={id} required minLength={2} maxLength={120} autoComplete="organization" value={workshop} onChange={(e) => setWorkshop(e.target.value)} />}</Field>
            <Field label="Your name">{(id) => <Input id={id} required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            <Act type="submit" busy={busy === 'save'}>Continue</Act>
          </form>
        ) : (
          <div className="grid gap-3">
            <h1 className="mb-3 text-2xl font-semibold">Start with a rejection</h1>
            <Act busy={busy === 'sample'} onClick={sample}>Try a sample</Act>
            <Button variant="outline" disabled={!!busy} onClick={() => go('/app/rejections/new')}>Add my own</Button>
          </div>
        )}
      </main>
    </div>
  )
}
