import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const configured = !!url && !!key
// Google returns here with an error in the address when a sign-in fails. Read it before the client clears it.
const back = new URLSearchParams(location.hash.slice(1) || location.search)
export const oauthError = back.get('error') === 'access_denied' ? 'Sign-in was cancelled.'
  : back.get('error') ? 'That sign-in did not finish. Try again, or use your email.' : ''
export const db = createClient(url ?? 'http://localhost', key ?? 'missing')

/** Calls the signed-in API. Throws an Error with a message that can be shown as is. */
export async function api<T = { ok: true }>(action: string, body: object = {}): Promise<T> {
  const { data } = await db.auth.getSession()
  return send('api', JSON.stringify({ action, ...body }), {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${data.session?.access_token ?? key}`,
  })
}

/** Calls the operator endpoint, which needs only the link. */
export const operatorApi = <T>(form: FormData): Promise<T> => send('operator', form, {})

async function send<T>(name: string, body: BodyInit, headers: Record<string, string>): Promise<T> {
  const res = await fetch(`${url}/functions/v1/${name}`, { method: 'POST', headers: { apikey: key!, ...headers }, body })
    .catch(() => { throw new Error('No internet connection. Check it and try again.') })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'Something went wrong. Try again.')
  return json
}

export type Provider = 'google'
/** Leaves for Google. Checks first that it is switched on in Supabase, which otherwise shows a page of code. */
export async function signInWith(provider: Provider) {
  const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key! } }).catch(() => null)
  if (!res?.ok) throw new Error('No internet connection. Check it and try again.')
  if (!(await res.json()).external?.[provider]) throw new Error('Google sign-in is not switched on yet. Use your email for now.')
  const { data, error } = await db.auth.signInWithOAuth({ provider, options: { redirectTo: `${location.origin}/login`, skipBrowserRedirect: true } })
  if (error) throw new Error(error.message)
  window.top!.location.assign(data.url!) // Google does not open inside the phone view's frame, so the whole window goes
}

/** Unwraps a Supabase result or throws. */
export function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message)
  return r.data as NonNullable<T>
}
