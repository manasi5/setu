import { type FormEvent, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Act, Avatar, Field, Page, Password } from '@/components/ui'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { dataUrl, shrink } from '@/lib/files'
import { useAction, useAuth, useOrg } from '@/lib/hooks'
import { db, must } from '@/lib/supabase'
import type { Profile as Person } from '@/lib/types'

const METHODS: Record<string, string> = { email: 'Email and password', google: 'Google', apple: 'Apple' }

export default function Profile() {
  const { session, profile, reload } = useAuth()
  const org = useOrg()
  const { busy, go } = useAction()
  const picker = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState<string>()
  const [current, setCurrent] = useState('')
  const [fresh, setFresh] = useState('')
  const [wrong, setWrong] = useState('')
  const user = session!.user
  const saved = profile?.full_name ?? '', name = typed ?? saved
  const methods: string[] = user.app_metadata.providers ?? ['email']

  const save = async (change: Partial<Person>) => {
    const rows = must(await db.from('memberships').update(change).eq('user_id', user.id).select('user_id'))
    if (!rows.length) throw new Error('This could not be saved. Try again.')
    await reload()
  }
  const rename = (e: FormEvent) => {
    e.preventDefault()
    go('name', async () => { await save({ full_name: name.trim() }); setTyped(undefined); toast.success('Saved') })
  }
  const photo = (file?: File) => file && go('photo', async () => { await save({ photo: await dataUrl(await shrink(file, 320)) }); toast.success('Photo saved') })
  const change = (e: FormEvent) => {
    e.preventDefault()
    setWrong('')
    go('password', async () => {
      // Someone at an unlocked computer should not be able to take over the account.
      const check = await db.auth.signInWithPassword({ email: user.email!, password: current })
      if (check.error) return setWrong(check.error.code === 'invalid_credentials' ? 'The current password is wrong.' : check.error.message)
      const { error } = await db.auth.updateUser({ password: fresh })
      if (error) return setWrong(error.code === 'same_password' ? 'Choose a password you are not using now.' : error.message)
      setCurrent(''); setFresh('')
      toast.success('Password changed')
    })
  }

  return (
    <Page title="Your profile" back={{ to: '/app', label: 'Command Centre' }}>
      <div className="grid max-w-xl gap-10">
        <section className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <Avatar name={saved} photo={profile?.photo ?? null} className="size-24 text-3xl" />
          <div className="flex flex-wrap gap-2">
            <input ref={picker} type="file" accept="image/*" hidden aria-label="Profile photo" onChange={(e) => { photo(e.target.files?.[0]); e.target.value = '' }} />
            <Act variant="outline" busy={busy === 'photo'} onClick={() => picker.current!.click()}>{profile?.photo ? 'Change photo' : 'Add a photo'}</Act>
            {profile?.photo && <Button variant="ghost" disabled={!!busy} onClick={() => go('remove', () => save({ photo: null }))}>Remove photo</Button>}
          </div>
        </section>

        <form onSubmit={rename} className="flex items-end gap-3">
          <Field label="Your name" className="flex-1">{(id) => <Input id={id} required maxLength={120} autoComplete="name" value={name} onChange={(e) => setTyped(e.target.value)} />}</Field>
          <Act type="submit" variant="outline" busy={busy === 'name'} disabled={!name.trim() || name.trim() === saved}>Save</Act>
        </form>

        <dl className="divide-y rounded-lg border bg-card">
          {[['Email', user.email], ['You sign in with', methods.map((m) => METHODS[m] ?? m).join(', ')], ['Workshop', org.name]].map(([k, v]) => (
            <div key={k} className="grid gap-x-4 px-4 py-3.5 sm:grid-cols-[10rem_1fr]"><dt className="text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>
          ))}
        </dl>

        {methods.includes('email') && (
          <form onSubmit={change} className="grid gap-5">
            <h2 className="text-lg font-semibold">Change password</h2>
            <input type="email" autoComplete="username" value={user.email} readOnly hidden />
            <Field label="Current password">{(id) => <Password id={id} required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}</Field>
            <Field label="New password" note="At least 8 characters">{(id) => <Password id={id} required minLength={8} autoComplete="new-password" value={fresh} onChange={(e) => setFresh(e.target.value)} />}</Field>
            {wrong && <p role="alert" className="text-destructive">{wrong}</p>}
            <Act type="submit" variant="outline" className="justify-self-start" busy={busy === 'password'}>Change password</Act>
          </form>
        )}

        <div className="flex flex-wrap gap-3">
          <Link to="/app/settings" className={buttonVariants({ variant: 'outline' })}>Workshop settings</Link>
          <Button variant="ghost" onClick={() => db.auth.signOut()}>Sign out</Button>
        </div>
      </div>
    </Page>
  )
}
