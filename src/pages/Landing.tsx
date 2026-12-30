import { Camera, Check, FileText, Keyboard, Menu, Mic, X } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Logo, ThemeToggle } from '@/components/ui'
import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/lib/hooks'
import { COMPARE, estimate, PLANS, rupees } from '@/lib/plans'
import { track } from '@/lib/track'
import './landing.css'

const INPUTS = [
  [FileText, 'Rejection notice'],
  [Mic, 'Voice answer'],
  [Camera, 'Photo'],
  [Keyboard, 'Written answer'],
] as const
const FOUND = [['Part', 'Flange, 6 hole'], ['Lot', 'FL-2291'], ['Defect', 'Bore diameter 42.08 mm against 42.00 +0.05/-0.00 mm'], ['Rejected', '1 of 2,400 received']]
const PROMISES = [
  ['A person confirms the cause', 'Setu never decides the cause for you. Points without an accepted answer say “Not confirmed yet”.'],
  ['Your operator’s name stays out', 'The reply explains what happened on the job, not who was on the machine.'],
  ['Your papers stay in your workshop', 'Only your workshop’s account can open its rejections, photos and recordings.'],
]

const LINKS = [['#how', 'How it works'], ['#features', 'Features'], ['#benefits', 'Benefits'], ['#pricing', 'Pricing']]
const FEATURES = [
  ['Asks again when an answer is vague', 'If the operator says “operator error”, Setu asks what exactly happened.'],
  ['Shows when to remind someone', 'After four hours without an answer, the reminder is ready to share.'],
  ['Keeps every promise in one place', 'What you promised each customer stays on their page, with its date.'],
  ['Puts the week in order', 'The first screen lists what is late, what needs you and what is only waiting.'],
]
const BENEFITS = [
  ['The owner or quality person', 'You see the deadline, what is missing and a draft you can defend, without walking the shop floor for each answer.'],
  ['The machine operator', 'They answer in their own language in a few minutes. The questions ask about the job, not about blame.'],
  ['Your customer’s quality team', 'They get a clear reply with numbered records behind it. Open points are marked, not hidden.'],
]
const COSTS = [['Setting up', '₹0'], ['Operators', '₹0, no login or app'], ['Sharing the link', '₹0, by QR code or a copied message'], ['AI reading and voice', '₹0, included']]

export default function Landing() {
  const { session } = useAuth()
  const [menu, setMenu] = useState(false)
  // The page is drawn after the browser has looked for #pricing, so go there now.
  useEffect(() => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView() }, [])
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const ref = q.get('ref')
    if (ref) sessionStorage.setItem('ref', ref.slice(0, 8))
    track('landing_viewed', { source: ref ? 'referral' : (q.get('utm_source') ?? 'direct').slice(0, 40) })
  }, [])
  return (
    <div className="lp">
      <header className="sticky top-0 z-30 border-b bg-sidebar pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-5">
          <Logo />
          <nav className="flex gap-7 text-sm text-muted-foreground max-md:hidden" aria-label="Page">
            {LINKS.map(([to, label]) => <a key={to} href={to} className="py-2 transition-colors hover:text-foreground">{label}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Link to={session ? '/app' : '/login'} className={buttonVariants({ variant: 'outline' })}>{session ? 'Open Setu' : 'Sign in'}</Link>
            {!session && <Link to="/signup" className={buttonVariants({ variant: 'outline', className: 'max-md:hidden' })}>Create account</Link>}
            <button type="button" aria-expanded={menu} aria-controls="menu" aria-label="Menu" onClick={() => setMenu(!menu)} className="-mr-2 grid size-11 place-items-center rounded-lg hover:bg-muted md:hidden">{menu ? <X className="size-5" /> : <Menu className="size-5" />}</button>
          </div>
        </div>
        {menu && (
          <nav id="menu" className="grid divide-y border-t px-5 md:hidden" aria-label="Page">
            {LINKS.map(([to, label]) => <a key={to} href={to} onClick={() => setMenu(false)} className="py-4">{label}</a>)}
          </nav>
        )}
      </header>
      <main>
        <section className="hero">
          <div className="scene">
            <picture>
              <source media="(max-width: 63.99rem)" srcSet="/photos/factory-left.jpg" />
              <img src="/photos/factory.jpg" alt="A vehicle chassis on an assembly line, with robot arms welding it" width={978} height={842} />
            </picture>
          </div>
          <div className="mx-auto w-full max-w-6xl px-5">
            <div className="max-w-xl">
              <h1 className="text-4xl leading-[1.1] font-semibold sm:text-[3.25rem]">Your customer rejected a lot. Find out why, and reply in time.</h1>
              <p className="mt-5 text-lg text-foreground/85">For machining workshops that supply auto parts. Setu asks your operator what happened and drafts the reply for you to approve.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/signup" className={buttonVariants({ size: 'lg' })}>Try a sample rejection</Link>
                <a href="#pricing" className={buttonVariants({ size: 'lg', variant: 'outline', className: 'dark:bg-sidebar/70' })}>See prices</a>
              </div>
            </div>
          </div>
        </section>
        <div className="mx-auto max-w-6xl px-5">
          <section id="how" className="pt-16 pb-20 md:pt-24">
            <h2 className="max-w-2xl text-3xl leading-tight font-semibold sm:text-4xl">From the rejection notice to an approved reply</h2>
            <Flow />
          </section>

          <Step title="Upload the rejection" text="Add the PDF, a photo or the email text. Setu picks out the part, lot, defect and reply date, and marks anything it could not find.">
            <dl className="panel divide-y px-6 py-2">
              {FOUND.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[6rem_1fr] gap-4 py-3.5"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>
              ))}
              <div className="grid grid-cols-[6rem_1fr] items-center gap-4 py-3.5"><dt className="text-muted-foreground">Reply by</dt><dd><Alert>Check this date</Alert></dd></div>
            </dl>
          </Step>

          <Step flip title="Ask the operator" text="Show a QR code or send a link. The operator answers one question at a time in Hindi, Marathi or English, by speaking, taking a photo or writing. There is no app to install and no login.">
            <Phone />
          </Step>

          <Step title="Check it and reply" text="Every point shows the answer behind it. Accept, edit or leave out each one, then approve the reply and download it as a Word file.">
            <div className="panel divide-y">
              <div className="p-6">
                <h3 className="font-semibold">What we did with this lot</h3>
                <p className="mt-2">480 pieces are kept aside.</p>
                <p className="mt-1 text-sm text-muted-foreground">Based on 1 answer</p>
              </div>
              <div className="p-6">
                <h3 className="font-semibold">Cause</h3>
                <p className="mt-2">One size check was missed at a shift change, after 1,900 pieces.</p>
                <p className="mt-1 mb-3 text-sm text-muted-foreground">Based on 1 answer</p>
                <Alert>Not confirmed</Alert>
              </div>
            </div>
          </Step>

          <section id="features" className="border-t py-16 md:py-24">
            <h2 className="max-w-2xl text-3xl leading-tight font-semibold sm:text-4xl">The whole investigation on one page</h2>
            <div className="mt-10 grid items-start gap-x-16 gap-y-12 lg:grid-cols-[1.15fr_1fr]">
              <Investigation />
              <dl className="divide-y">
                {FEATURES.map(([title, body]) => (
                  <div key={title} className="py-5 first:pt-0 last:pb-0"><dt className="text-lg font-semibold">{title}</dt><dd className="mt-1 text-muted-foreground">{body}</dd></div>
                ))}
              </dl>
            </div>
          </section>

          <section id="benefits" className="border-t py-16 md:py-24">
            <h2 className="max-w-2xl text-3xl leading-tight font-semibold sm:text-4xl">What each person gets</h2>
            <div className="mt-10 grid items-stretch gap-x-16 gap-y-10 lg:grid-cols-2">
              <img src="/photos/operator.jpg" alt="An operator typing at a CNC machine’s control panel" width={1300} height={867} loading="lazy" className="h-full max-h-120 w-full rounded-xl object-cover" />
              <dl className="grid content-center gap-8">
                {BENEFITS.map(([title, body]) => (
                  <div key={title}><dt className="text-lg font-semibold">{title}</dt><dd className="mt-1 text-muted-foreground">{body}</dd></div>
                ))}
              </dl>
            </div>
          </section>

          <section className="border-t py-16 md:py-24">
            <h2 className="max-w-2xl text-3xl leading-tight font-semibold sm:text-4xl">If Setu doesn’t know the cause, it says so.</h2>
            <dl className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-3">
              {PROMISES.map(([title, body]) => (
                <div key={title}><dt className="text-lg font-semibold">{title}</dt><dd className="mt-2 text-muted-foreground">{body}</dd></div>
              ))}
            </dl>
          </section>

          <Pricing signedIn={!!session} />

          <section className="panel mb-20 flex flex-wrap items-center justify-between gap-6 p-8 md:p-12">
            <h2 className="max-w-xl text-3xl leading-tight font-semibold">Have a rejection waiting for a reply?</h2>
            <Link to={session ? '/app/rejections/new' : '/signup'} className={buttonVariants({ size: 'lg' })}>{session ? 'Add your rejection' : 'Create your account'}</Link>
          </section>
        </div>
      </main>
      <footer className="border-t bg-sidebar">
        <div className="mx-auto grid max-w-6xl gap-2 px-5 py-8 text-sm text-muted-foreground">
          <p>Setu, for machining workshops. Free during the trial.</p>
          <p className="[&_a]:underline [&_a]:underline-offset-4">Operator photograph: <a href="https://commons.wikimedia.org/wiki/File:Bnewpic.jpg">Bareiss</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, resized.</p>
        </div>
      </footer>
    </div>
  )
}

/** Part of the investigation page, with the same sample lot the product creates. */
const Investigation = () => (
  <div className="panel divide-y">
    <div className="p-6">
      <h3 className="font-semibold">What happened</h3>
      <p className="mt-2">Bearing bore 52.041 mm against 52.000 +0.030/-0.000 mm</p>
      <div className="relative mt-9 mb-2 h-2 rounded-full bg-secondary" aria-hidden>
        <span className="absolute inset-y-0 left-[12%] w-[55%] rounded-full bg-signal/45" />
        <span className="absolute -top-1.5 left-[87%] h-5 w-1 rounded-full bg-warn" />
        <span className="absolute -top-7 left-[87%] -translate-x-1/2 text-sm text-warn">52.041</span>
      </div>
      <p className="relative h-6 text-sm text-muted-foreground" aria-hidden><span className="absolute left-[12%] -translate-x-1/2">52.000</span><span className="absolute left-[67%] -translate-x-1/2">52.030</span></p>
      <p className="mt-1 text-sm text-muted-foreground">0.011 mm above the upper limit</p>
    </div>
    <div className="p-6">
      <h3 className="font-semibold">Likely root cause</h3>
      <p className="mt-2">Tool or insert change</p>
      <p className="mt-1 mb-3 text-sm text-muted-foreground">The operator said the boring insert was changed after about 410 pieces.</p>
      <Alert>Not confirmed</Alert>
    </div>
    <div className="p-6">
      <h3 className="font-semibold">Missing information</h3>
      <p className="mt-2">One of five questions has no answer yet</p>
    </div>
  </div>
)

function Pricing({ signedIn }: { signedIn: boolean }) {
  const [count, setCount] = useState(3)
  const cost = estimate(count)
  const cell = (v: string | boolean) => (v === true ? <Check className="size-5 text-signal" aria-label="Included" /> : v === false ? <span className="text-muted-foreground">No</span> : <span className={v === 'Planned' ? 'text-muted-foreground' : undefined}>{v}</span>)
  return (
    <section id="pricing" className="border-t py-16 md:py-24">
      <h2 className="max-w-2xl text-3xl leading-tight font-semibold sm:text-4xl">Free during the trial. These are the planned prices after it.</h2>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">Every workshop can use everything that is built today without paying. Setu does not ask for a card.</p>

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {[PLANS.basic, PLANS.premium].map((p) => (
          <div key={p.name} className="panel flex flex-col p-6 md:p-8">
            <h3 className="text-xl font-semibold">{p.name}</h3>
            <p className="mt-1 text-muted-foreground">{p.who}</p>
            <p className="mt-6"><span className="text-4xl font-semibold">{rupees(p.price)}</span> <span className="text-muted-foreground">a month</span></p>
            <p className="mt-1 mb-7 text-muted-foreground">{p.limit ? `Up to ${p.limit} rejections a month` : 'No limit on rejections'}</p>
            <Link to={signedIn ? '/app' : '/signup'} className={buttonVariants({ size: 'lg', variant: p.limit ? 'outline' : 'default', className: 'mt-auto' })}>{signedIn ? 'Open Setu' : 'Start free'}</Link>
          </div>
        ))}
      </div>

      <h3 className="mt-14 text-xl font-semibold">Compare the plans</h3>
      <table className="mt-4 w-full table-fixed text-left">
        <thead><tr className="border-b"><th scope="col" className="w-1/2 py-3 pr-4 font-medium text-muted-foreground"><span className="sr-only">Feature</span></th><th scope="col" className="py-3 pr-3 font-semibold">Basic</th><th scope="col" className="py-3 font-semibold">Premium</th></tr></thead>
        <tbody>
          {COMPARE.map(([name, basic, premium]) => (
            <tr key={name} className="border-b"><th scope="row" className="py-3.5 pr-4 font-normal">{name}</th><td className="py-3.5 pr-3">{cell(basic)}</td><td className="py-3.5">{cell(premium)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-sm text-muted-foreground">“Planned” is not built yet.</p>

      <div className="mt-14 grid gap-x-16 gap-y-10 lg:grid-cols-2">
        <div>
          <h3 className="text-xl font-semibold">Estimate your cost</h3>
          <label htmlFor="count" className="mt-5 flex items-baseline justify-between"><span>Rejections in a month</span><output htmlFor="count" className="text-2xl font-semibold">{count}</output></label>
          <input id="count" type="range" min={1} max={30} value={count} onChange={(e) => setCount(+e.target.value)} className="mt-2 h-11 w-full cursor-pointer accent-signal" />
          <dl className="mt-3 divide-y border-y" aria-live="polite">
            {[['Plan that fits', cost.plan], ['A month', rupees(cost.month)], ['A year', rupees(cost.year)], ['For each rejection', `About ${rupees(cost.each)}`]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>
            ))}
          </dl>
        </div>
        <div>
          <h3 className="text-xl font-semibold">No other costs</h3>
          <dl className="mt-5 divide-y border-y">
            {COSTS.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-3"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
          </dl>
          <p className="mt-3 text-sm text-muted-foreground">Prices are before tax. Your phone’s own data charges apply.</p>
        </div>
      </div>
    </section>
  )
}

const Step = ({ title, text, flip, children }: { title: string; text: string; flip?: boolean; children: ReactNode }) => (
  <section className="grid items-center gap-x-16 gap-y-8 border-t py-16 md:grid-cols-2 md:py-24">
    <div className={flip ? 'md:order-2' : undefined}>
      <h2 className="text-3xl leading-tight font-semibold sm:text-4xl">{title}</h2>
      <p className="mt-4 max-w-md text-lg text-muted-foreground">{text}</p>
    </div>
    <div>{children}</div>
  </section>
)

/** The sample rejection part-way through: 4 of its 6 questions answered. */
const Flow = () => (
  <div className="flow mt-14" role="img" aria-label="The rejection notice and the operator’s voice, photo and written answers come together. Reply due in 3 days, 4 of 6 questions answered. The last step is an approved reply.">
    <ul className="flow-in">
      {INPUTS.map(([Icon, label]) => (
        <li key={label}><i className="flow-icon"><Icon className="size-5" /></i><span>{label}</span><Check className="tick size-5" /></li>
      ))}
    </ul>
    <svg className="wires" viewBox="0 0 100 100" preserveAspectRatio="none">
      {['', 'pulse'].map((c) => (
        <g key={c} className={c}>
          {[[11, 41], [37, 47], [63, 53], [89, 59]].map(([from, to]) => <path key={from} d={`M0 ${from} C55 ${from} 45 ${to} 102 ${to}`} />)}
        </g>
      ))}
    </svg>
    <div className="dial">
      <svg viewBox="0 0 200 200">
        <circle className="dial-face" cx="100" cy="100" r="94" />
        <circle className="dial-ticks" cx="100" cy="100" r="82" pathLength="100" />
        <circle className="dial-arc" cx="100" cy="100" r="94" pathLength="100" />
      </svg>
      <div className="dial-text">
        <p>Reply due in</p>
        <p className="text-6xl leading-tight font-semibold">3 days</p>
        <p className="tick">4 of 6 answered</p>
      </div>
    </div>
    <div className="w-full max-lg:w-auto"><div className="arrow" /></div>
    <div className="flow-out"><span><Check className="size-12" /></span>Reply approved</div>
  </div>
)

/** The operator's screen, drawn with the same words the product uses. */
const Phone = () => (
  <div className="light mx-auto w-full max-w-xs rounded-[2rem] border-8 border-[#2a3d4b] bg-background p-6 text-foreground" aria-hidden>
    <p className="text-sm text-muted-foreground">2 / 6</p>
    <p lang="hi" className="mt-3 text-2xl leading-snug font-medium">कितने पीस के बाद साइज़ चेक किया? कोई चेकिंग छूट गई थी?</p>
    <div lang="hi" className="mt-10 grid gap-3 text-center text-lg font-medium">
      <span className="rounded-lg bg-primary py-4 text-primary-foreground">बोलकर बताएँ</span>
      <span className="grid grid-cols-2 gap-3">
        <span className="rounded-lg border bg-card py-3">फ़ोटो</span><span className="rounded-lg border bg-card py-3">लिखें</span>
      </span>
    </div>
  </div>
)
