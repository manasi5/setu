import { type FormEvent, type ReactNode, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Act, Field, Password, Scene } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAction, useAuth } from '@/lib/hooks'
import { db, oauthError, type Provider, signInWith } from '@/lib/supabase'
import { identify, track } from '@/lib/track'

const TEXT = {
  login: { title: 'Sign in', note: 'Welcome back to your workshop.', button: 'Sign in' },
  signup: { title: 'Create account', note: 'Free during the trial. No card needed.', button: 'Create account' },
  forgot: { title: 'Reset your password', note: 'We will email you a link.', button: 'Send reset link' },
  reset: { title: 'Choose a new password', note: 'You will stay signed in on this device.', button: 'Save password' },
}
const PROVIDERS: [Provider, string, ReactNode][] = [
  ['google', 'Continue with Google', (
    <svg key="g" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>)],
  ['apple', 'Continue with Apple', (
    <svg key="a" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>)],
]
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
  const other = useAction()
  const [error, setError] = useState(oauthError)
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

  const enter = mode === 'login' || mode === 'signup'
  return (
    <Scene back={mode === 'forgot' ? '/login' : '/'} title={TEXT[mode].title} note={sent ? undefined : TEXT[mode].note}>
      {sent ? <p role="status">{sent}</p> : (
        <>
          {enter && (
            <div className="grid gap-3">
              {PROVIDERS.map(([id, label, mark]) => (
                <Button key={id} variant="outline" size="lg" disabled={busy || !!other.busy} aria-busy={other.busy === id} className="gap-3 [&_svg]:size-5"
                  onClick={() => { setError(''); other.go(id, () => signInWith(id).catch((e: Error) => setError(e.message))) }}>
                  {mark}{label}
                </Button>
              ))}
              <p className="mt-3 flex items-center gap-4 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">or use your email</p>
            </div>
          )}
          <form onSubmit={submit} className={enter ? 'mt-4 grid gap-5' : 'grid gap-5'}>
            {mode !== 'reset' && (
              <Field label="Email">{(id) => <Input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
            )}
            {mode !== 'forgot' && (
              <Field label="Password" note={mode === 'login' ? <Link to="/forgot" className="underline underline-offset-4">Forgot password?</Link> : 'At least 8 characters'}>
                {(id) => <Password id={id} required minLength={mode === 'login' ? undefined : 8}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />}
              </Field>
            )}
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <Act type="submit" size="lg" busy={busy}>{TEXT[mode].button}</Act>
          </form>
        </>
      )}
      <p className="mt-6 text-sm text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4">
        {mode === 'login' ? <>New to Setu? <Link to="/signup">Create account</Link></> : <>Already have an account? <Link to="/login">Sign in</Link></>}
      </p>
    </Scene>
  )
}
