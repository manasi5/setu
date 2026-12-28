import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// deno-lint-ignore no-explicit-any
export type DB = SupabaseClient<any, 'public', any>
export const env = (name: string) => Deno.env.get(name) ?? ''

const url = env('SUPABASE_URL')
/** Supabase is replacing its anon and service_role keys. Use the new kind when the project has it. */
const keyFrom = (dictionary: string, legacy: string): string => {
  try { return JSON.parse(env(dictionary)).default || env(legacy) } catch { return env(legacy) }
}
const publicKey = keyFrom('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')
const secretKey = keyFrom('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
export const admin = (): DB =>
  createClient(url, secretKey, { auth: { persistSession: false } })

/** Client that acts as the signed-in person, so row security applies to everything it reads. */
export const asUser = (auth: string): DB =>
  createClient(url, publicKey, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  })

/** An error whose message is safe and useful to show. */
export class Problem extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

const cors = {
  'Access-Control-Allow-Origin': env('APP_ORIGIN') || '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function serve(handler: (req: Request) => Promise<unknown>) {
  const port = Number(env('PORT')) // set only by the local runner
  const run = async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
    try {
      return Response.json(await handler(req), { headers: cors })
    } catch (e) {
      const known = e instanceof Problem
      if (!known) console.error(e instanceof Error ? e.message : e)
      return Response.json(
        { error: known ? e.message : 'Something went wrong on our side. Try again.' },
        { status: known ? e.status : 500, headers: cors },
      )
    }
  }
  if (port) Deno.serve({ port, hostname: '127.0.0.1', onListen: () => console.log('ready') }, run)
  else Deno.serve(run)
}

/** Unwraps a Supabase result, turning database errors into thrown ones. */
// deno-lint-ignore no-explicit-any
export function must(r: { data: any; error: { message: string } | null }): any {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

export async function logEvent(
  db: DB,
  e: { name: string; org_id: string; user_id: string; case_id?: string; props?: Record<string, unknown> },
) {
  await db.from('events').insert({ ...e, props: e.props ?? {} })
  const key = env('POSTHOG_KEY')
  if (!key) return
  await fetch(`${env('POSTHOG_HOST') || 'https://eu.i.posthog.com'}/i/v0/e/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: key,
      event: e.name,
      distinct_id: e.user_id,
      properties: { ...e.props, $geoip_disable: true },
    }),
    signal: AbortSignal.timeout(3000),
  }).catch(() => {})
}

// Operator links carry an HMAC of the invite id, so no usable token is ever stored.
export async function sign(inviteId: string): Promise<string> {
  const secret = env('LINK_SECRET')
  if (secret.length < 32) throw new Error('LINK_SECRET is missing or too short')
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(inviteId)))
  return btoa(String.fromCharCode(...mac)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

export function sameText(a: string, b: string): boolean {
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.min(a.length, b.length); i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
