import { type FormEvent, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Act, Field, Logo } from '@/components/ui'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/lib/hooks'
import { db } from '@/lib/supabase'
import { identify, track } from '@/lib/track'

const TEXT = {
  login: { title: 'Sign in', button: 'Sign in' },
  signup: { title: 'Create your account', button: 'Create account' },
  forgot: { title: 'Reset your password', button: 'Send reset link' },
  reset: { title: 'Choose a new password', button: 'Save password' },
}
const FRIENDLY: Record<string, string> = {
  invalid_credentials: 'The email or password is wrong.',
  user_already_exists: 'This email already has an account. Sign in instead.',
  weak_password: 'Use at least 8 characters.',
  over_email_send_rate_limit: 'Too many tries. Wait a few minutes.',
}

export default function Auth({ mode }: { mode: keyof typeof TEXT }) {
  const { session, ready, org } = useAuth()
  const go = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState('')

  if (session && ready && (mode === 'login' || mode === 'signup')) return <Navigate to={org ? '/app' : '/welcome'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { data, error } =
      mode === 'login' ? await db.auth.signInWithPassword({ email, password })
        : mode === 'signup' ? await db.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/welcome` } })
          : mode === 'forgot' ? await db.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset` })
            : await db.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(FRIENDLY[error.code ?? ''] ?? error.message)
    if (mode === 'signup') {
      const d = data as { user: { id: string } | null; session: unknown }
      if (d.user) identify(d.user.id, null)
      track('signed_up', { source: sessionStorage.getItem('ref') ? 'referral' : 'direct' })
      if (!d.session) setSent('Open the link we sent to your email to finish.')
    }
    if (mode === 'forgot') setSent('If this email has an account, a reset link is on its way.')
    if (mode === 'reset') go('/app')
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col px-4 py-6">
      <Logo />
      <main className="my-auto py-10">
        <h1 className="mb-6 text-2xl font-semibold">{TEXT[mode].title}</h1>
        {sent ? <p role="status">{sent}</p> : (
          <form onSubmit={submit} className="grid gap-5">
            {mode !== 'reset' && (
              <Field label="Email">{(id) => <Input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
            )}
            {mode !== 'forgot' && (
              <Field label="Password" note={mode === 'login' ? undefined : 'At least 8 characters'}>
                {(id) => <Input id={id} type="password" required minLength={mode === 'login' ? undefined : 8}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />}
              </Field>
            )}
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <Act type="submit" busy={busy}>{TEXT[mode].button}</Act>
          </form>
        )}
        <div className="mt-6 flex justify-between text-sm [&_a]:underline [&_a]:underline-offset-4">
          {mode === 'login' ? <><Link to="/signup">Create an account</Link><Link to="/forgot">Forgot password</Link></> : <Link to="/login">Sign in instead</Link>}
        </div>
      </main>
    </div>
  )
}
