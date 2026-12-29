import type { Session } from '@supabase/supabase-js'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { db, must } from './supabase'
import { forget, identify } from './track'
import type { Org, Profile } from './types'

interface Auth { session: Session | null; org: Org | null; profile: Profile | null; ready: boolean; reload: () => Promise<void> }
const AuthContext = createContext<Auth>({ session: null, org: null, profile: null, ready: false, reload: async () => {} })
export const useAuth = () => useContext(AuthContext)
export const useOrg = () => useContext(AuthContext).org!

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [org, setOrg] = useState<Org | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [known, setKnown] = useState(false)
  const [loadedFor, setLoadedFor] = useState<string>()
  const user = session?.user.id
  // Signed in is not enough: wait for this person's workshop, or they are sent to set one up again.
  const ready = known && (!user || loadedFor === user)

  const load = useCallback(async () => {
    const id = (await db.auth.getSession()).data.session?.user.id
    const [{ data }, own] = await Promise.all([
      db.from('orgs').select('id, name, allow_shared_ai, referral_code').limit(1).maybeSingle(),
      db.from('memberships').select('full_name, photo').eq('user_id', id ?? '').limit(1).maybeSingle(),
    ])
    setOrg(data)
    setProfile(own.data)
    if (id) identify(id, data?.id ?? null)
  }, [])

  useEffect(() => {
    db.auth.getSession().then(({ data }) => { setSession(data.session); setKnown(true) })
    const { data } = db.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'SIGNED_OUT') { setOrg(null); setProfile(null); setLoadedFor(undefined); forget() }
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (user) load().finally(() => setLoadedFor(user))
  }, [user, load])

  return <AuthContext value={{ session, org, profile, ready, reload: load }}>{children}</AuthContext>
}

/** Loads data for a page. `refresh` reloads quietly, without going back to the skeleton. */
export function useData<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const latest = useRef(load)
  latest.current = load
  const run = useRef(0)
  const refresh = useCallback(async () => {
    const mine = ++run.current
    try {
      const d = await latest.current()
      if (mine === run.current) { setData(d); setError(undefined) }
    } catch (e) {
      if (mine === run.current) setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    setData(undefined)
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return { data, error, refresh, setData }
}

/** Runs one action at a time and shows its error. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null)
  const go = async (name: string, work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(name)
    try { await work() } catch (e) { toast.error((e as Error).message) } finally { setBusy(null) }
  }
  return { busy, go }
}

export const fileUrl = async (path: string) =>
  must(await db.storage.from('case-files').createSignedUrl(path, 600)).signedUrl

/** Opens a file in a new tab. The tab opens first, during the click, because Safari blocks one that opens after a wait. */
export async function openFile(path: string) {
  const tab = window.open('', '_blank')
  try {
    const url = await fileUrl(path)
    if (!tab) return location.assign(url)
    tab.opener = null
    tab.location.replace(url)
  } catch (e) { tab?.close(); throw e }
}
