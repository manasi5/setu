import { type FormEvent, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Act, Field, Scene } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAction, useAuth } from '@/lib/hooks'
import { api, db, must } from '@/lib/supabase'
import { track } from '@/lib/track'

export default function Welcome() {
  const { session, org, ready, reload } = useAuth()
  const go = useNavigate()
  const { busy, go: run } = useAction()
  const [typed, setName] = useState<string>()
  const name = typed ?? session?.user.user_metadata?.full_name ?? '' // Google and Apple may already know it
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
    <Scene title={ready && org ? 'Start with a rejection' : 'Your workshop'} note={ready && org ? 'You can add more later.' : 'This name goes on your replies to customers.'}>
        {!ready ? null : !org ? (
          <form onSubmit={save} className="grid gap-5">
            <Field label="Workshop name">{(id) => <Input id={id} required minLength={2} maxLength={120} autoComplete="organization" value={workshop} onChange={(e) => setWorkshop(e.target.value)} />}</Field>
            <Field label="Your name">{(id) => <Input id={id} required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            <Act type="submit" size="lg" busy={busy === 'save'}>Continue</Act>
          </form>
        ) : (
          <div className="grid gap-3">
            <Act size="lg" busy={busy === 'sample'} onClick={sample}>Try a sample</Act>
            <Button size="lg" variant="outline" disabled={!!busy} onClick={() => go('/app/rejections/new')}>Add my own</Button>
          </div>
        )}
    </Scene>
  )
}
