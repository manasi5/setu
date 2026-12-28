import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const configured = !!url && !!key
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

/** Unwraps a Supabase result or throws. */
export function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message)
  return r.data as NonNullable<T>
}
