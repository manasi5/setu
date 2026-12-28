import { Camera, Check, FileText, Keyboard, Mic } from 'lucide-react'
import { type ReactNode, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Logo } from '@/components/ui'
import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/lib/hooks'
import { track } from '@/lib/track'
import './landing.css'

const INPUTS = [
  [FileText, 'Rejection notice', '#2563eb'],
  [Mic, 'Voice answer', '#0f8a6a'],
  [Camera, 'Photo', '#c2570c'],
  [Keyboard, 'Written answer', '#0b7fb8'],
] as const
const FOUND = [['Part', 'Flange, 6 hole'], ['Lot', 'FL-2291'], ['Defect', 'Bore diameter 42.08 mm against 42.00 +0.05/-0.00 mm'], ['Rejected', '1 of 2,400 received']]
const PROMISES = [
  ['A person confirms the cause', 'Setu never decides the cause for you. Points without an accepted answer say “Not confirmed yet”.'],
  ['Your operator’s name stays out', 'The reply explains what happened on the job, not who was on the machine.'],
  ['Your papers stay in your workshop', 'Only your workshop’s account can open its rejections, photos and recordings.'],
]

export default function Landing() {
  const { session } = useAuth()
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const ref = q.get('ref')
    if (ref) sessionStorage.setItem('ref', ref.slice(0, 8))
    track('landing_viewed', { source: ref ? 'referral' : (q.get('utm_source') ?? 'direct').slice(0, 40) })
  }, [])
  return (
    <div className="lp">
      <div className="mx-auto max-w-6xl px-5">
        <header className="flex h-18 items-center justify-between">
          <Logo />
          <Link to={session ? '/app' : '/login'} className={buttonVariants({ variant: 'ghost' })}>{session ? 'Open Setu' : 'Sign in'}</Link>
        </header>
        <main>
          <section className="pt-8 pb-20 md:pt-12 md:pb-28">
            <div className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1.35fr_1fr]">
              <h1 className="text-4xl leading-[1.1] font-semibold sm:text-[3.25rem]">Your customer rejected a lot. Find out why, and reply in time.</h1>
              <div>
                <p className="text-lg text-muted-foreground">For machining workshops that supply auto parts. Setu asks your operator what happened and drafts the reply for you to approve.</p>
                <Link to="/signup" className={buttonVariants({ size: 'lg', className: 'mt-5' })}>Try a sample rejection</Link>
              </div>
            </div>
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

          <Step flip title="Ask the operator" text="Send a link on WhatsApp. The operator answers one question at a time in Hindi, Marathi or English, by speaking, taking a photo or writing. There is no app to install and no login.">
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

          <section className="border-t py-20 md:py-28">
            <h2 className="max-w-2xl text-3xl leading-tight font-semibold sm:text-4xl">If Setu doesn’t know the cause, it says so.</h2>
            <dl className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-3">
              {PROMISES.map(([title, body]) => (
                <div key={title}><dt className="text-lg font-semibold">{title}</dt><dd className="mt-2 text-muted-foreground">{body}</dd></div>
              ))}
            </dl>
          </section>

          <section className="panel mb-20 flex flex-wrap items-center justify-between gap-6 p-8 md:p-12">
            <h2 className="max-w-xl text-3xl leading-tight font-semibold">Have a rejection waiting for a reply?</h2>
            <Link to={session ? '/app/rejections/new' : '/signup'} className={buttonVariants({ size: 'lg' })}>{session ? 'Add your rejection' : 'Create your account'}</Link>
          </section>
        </main>
        <footer className="border-t py-8 text-sm text-muted-foreground">Setu, for machining workshops. Free during the trial.</footer>
      </div>
    </div>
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
      {INPUTS.map(([Icon, label, color]) => (
        <li key={label}><i className="flow-icon" style={{ background: color }}><Icon className="size-5" /></i><span>{label}</span><Check className="tick size-5" /></li>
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
  <div className="light mx-auto w-full max-w-xs rounded-[2rem] border-8 border-[#1b2c50] bg-background p-6 text-foreground" aria-hidden>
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
