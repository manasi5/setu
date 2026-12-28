import type posthogType from 'posthog-js'
import { db } from './supabase'

// AARRR in one place. Only these properties may leave the browser: no names, no document text.
type Event =
  | 'landing_viewed' // acquisition
  | 'signed_up' | 'workshop_added' | 'customer_added' | 'reply_approved' | 'reply_downloaded' // activation
  | 'referral_shared' // referral
  | 'price_answered' // revenue
type Props = Partial<{ is_sample: boolean; source: string; band: string; not_confirmed: number; hours: number; format: string }>

const key = import.meta.env.VITE_POSTHOG_KEY as string | undefined
// Operator links are secrets, so analytics never loads on those pages.
const allowed = !!key && !location.pathname.startsWith('/o/')
let ph: Promise<typeof posthogType> | null = null
const load = () =>
  (ph ??= import('posthog-js').then(({ default: p }) => {
    p.init(key!, {
      api_host: import.meta.env.VITE_POSTHOG_HOST || 'https://eu.i.posthog.com',
      autocapture: false,
      capture_pageview: 'history_change',
      disable_session_recording: true,
      person_profiles: 'identified_only',
      persistence: 'localStorage',
      before_send: (e) => {
        // Case and customer ids say nothing useful, so paths are grouped.
        const tidy = (v: unknown) => (typeof v === 'string' ? v.replace(/[0-9a-f-]{36}/g, ':id').replace(/#.*$/, '') : v)
        if (e) for (const k of ['$current_url', '$pathname', '$referrer']) if (e.properties[k]) e.properties[k] = tidy(e.properties[k])
        return e
      },
    })
    return p
  }))

let who: { user_id: string; org_id: string | null } | null = null
export function identify(user_id: string, org_id: string | null) {
  who = { user_id, org_id }
  if (allowed) load().then((p) => p.identify(user_id))
}
export function forget() {
  who = null
  if (allowed) load().then((p) => p.reset())
}
export function startAnalytics() {
  if (allowed) load()
}
export function track(name: Event, props: Props = {}, case_id?: string) {
  if (allowed) load().then((p) => p.capture(name, props))
  // The database records signed_up itself, so it counts even before the email is confirmed.
  if (who && name !== 'signed_up') db.from('events').insert({ name, props, case_id, ...who }).then(() => {})
}
