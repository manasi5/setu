import { type FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Act, Field, Loading, Page, Pick } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAction, useAuth, useData, useOrg } from '@/lib/hooks'
import { api, db, must } from '@/lib/supabase'
import { track } from '@/lib/track'

const PRICES = { '0': 'I would not pay', '1-499': 'Under ₹500 a month', '500-999': '₹500 to ₹999 a month', '1000-1999': '₹1,000 to ₹1,999 a month', '2000+': '₹2,000 or more a month' }

export default function Settings() {
  const org = useOrg()
  const { reload } = useAuth()
  const { busy, go } = useAction()
  const [name, setName] = useState(org.name)
  const [price, setPrice] = useState('')
  const { data, error, refresh } = useData(async () => {
    const since = new Date(Date.now() - 86_400_000).toISOString()
    const [ai, today, failed] = await Promise.all([
      api<{ providers: string[] }>('ai_status'),
      db.from('ai_usage').select('id', { count: 'exact', head: true }).gte('created_at', since),
      db.from('ai_usage').select('id', { count: 'exact', head: true }).gte('created_at', since).eq('ok', false),
    ])
    return { providers: ai.providers, today: today.count ?? 0, failed: failed.count ?? 0 }
  }, [])
  if (!data) return <Page title="Settings"><Loading error={error} retry={refresh} /></Page>

  const rename = (e: FormEvent) => {
    e.preventDefault()
    go('name', async () => { must(await db.from('orgs').update({ name: name.trim() }).eq('id', org.id)); await reload(); toast.success('Saved') })
  }
  const share = () => go('share', async () => {
    await navigator.clipboard.writeText(`${location.origin}/?ref=${org.referral_code}`)
    track('referral_shared')
    toast.success('Link copied')
  })
  const allow = (on: boolean) => go('ai', async () => { must(await db.from('orgs').update({ allow_shared_ai: on }).eq('id', org.id)); await reload() })
  const answer = (band: string) => { setPrice(band); track('price_answered', { band }); toast.success('Thank you') }

  return (
    <Page title="Settings">
      <div className="grid max-w-xl gap-10">
        <form onSubmit={rename} className="flex items-end gap-3">
          <Field label="Workshop name" className="flex-1">{(id) => <Input id={id} required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Act type="submit" variant="outline" busy={busy === 'name'} disabled={name.trim() === org.name}>Save</Act>
        </form>

        <section>
          <h2 className="text-lg font-semibold">AI</h2>
          <p className="mt-1 text-muted-foreground">
            {data.providers.length
              ? `${data.today} requests in the last 24 hours${data.failed ? `, ${data.failed} failed` : ''}. Cost: ₹0.`
              : 'No AI is connected. Setu is using fixed questions and simple text reading.'}
          </p>
          <label className="mt-4 flex cursor-pointer gap-3 rounded-lg border bg-card p-4">
            <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={org.allow_shared_ai} disabled={busy === 'ai'} onChange={(e) => allow(e.target.checked)} />
            <span>
              <span className="font-medium">Also use Google Gemini and OpenRouter</span>
              <span className="block text-sm text-muted-foreground">Their free plans may use your documents to improve their products. Leave this off if your customer’s papers are confidential.</span>
            </span>
          </label>
        </section>

        <section>
          <h2 className="text-lg font-semibold">Plan</h2>
          <p className="mt-1 mb-4 text-muted-foreground">Setu is free during the trial. <Link to="/#pricing" className="text-primary-soft underline underline-offset-4">See the planned prices</Link></p>
          <Field label="What would you pay after that?">{(id) => <Pick id={id} value={price} onChange={answer} placeholder="Choose" options={PRICES} />}</Field>
        </section>

        <div className="flex flex-wrap gap-3">
          <Act variant="outline" busy={busy === 'share'} onClick={share}>Copy a link for another workshop</Act>
          <Button variant="ghost" onClick={() => db.auth.signOut()}>Sign out</Button>
        </div>
      </div>
    </Page>
  )
}
