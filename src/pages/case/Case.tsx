import { useEffect } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Alert, Back, Loading } from '@/components/ui'
import { caseTitle, due } from '@/lib/format'
import { useData } from '@/lib/hooks'
import { db, must } from '@/lib/supabase'
import type { Case as CaseRow, CaseFile, Evidence, Invite, Person, Question, Reply } from '@/lib/types'
import { cn } from '@/lib/utils'
import Answers from './Answers'
import Details from './Details'
import Investigation, { Contents } from './Investigation'
import Questions from './Questions'
import ReplyStep from './Reply'
import Timeline from './Timeline'

export interface CaseData {
  c: CaseRow & { customers: { name: string } }; files: CaseFile[]; questions: Question[]; invites: Invite[]
  evidence: Evidence[]; replies: Reply[]; people: Person[]
}
export interface StepProps { d: CaseData; refresh: () => Promise<void>; to: (step: Step) => void }
const STEPS = { investigation: 'Investigation', details: 'Details', questions: 'Questions', answers: 'Answers', reply: 'Reply' }
export type Step = keyof typeof STEPS

const natural = (d: CaseData): Step =>
  d.c.status === 'details' ? 'details'
    : d.c.status === 'approved' ? 'reply' : 'investigation'

export default function Case() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const { data: d, error, refresh } = useData(async (): Promise<CaseData> => {
    const by = (t: string) => db.from(t).select('*').eq('case_id', id).order('created_at')
    const [c, files, questions, invites, evidence, replies, people] = await Promise.all([
      db.from('cases').select('*, customers(name)').eq('id', id).maybeSingle().then(must),
      by('case_files').then(must), by('questions').then(must), by('invites').then(must), by('evidence').then(must), by('replies').then(must),
      db.from('operators').select('*').order('name').then(must),
    ])
    if (!c) throw new Error('Rejection not found')
    return { c, files, questions: [...questions].sort((a, b) => a.position - b.position), invites, evidence, replies, people } as CaseData
  }, [id])

  // Answers arrive from another phone, so keep looking while this page is open and visible.
  const collecting = d?.c.status === 'collecting'
  useEffect(() => {
    if (!collecting) return
    const look = () => { if (!document.hidden) refresh() }
    const t = setInterval(look, 8000)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [collecting, refresh])

  if (!d) return <Loading error={error} retry={refresh} />
  const asked = params.get('step') as Step | null
  const allowed: Record<Step, boolean> = {
    investigation: true, details: true, questions: d.c.status !== 'details', answers: d.evidence.length > 0, reply: d.replies.length > 0,
  }
  const step = asked && allowed[asked] ? asked : natural(d)
  const to = (s: Step) => { setParams({ step: s }); scrollTo(0, 0) }
  const when = due(d.c.reply_due)
  const props = { d, refresh, to }

  return (
    <>
      <Back to="/app/rejections">Rejections</Back>
      <div className="mb-6">
        <Link to={`/app/customers/${d.c.customer_id}`} className="text-muted-foreground underline-offset-4 hover:underline">{d.c.customers.name}</Link>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="text-2xl font-semibold">{caseTitle(d.c)}</h1>
          {d.c.status !== 'approved' && (when.late ? <Alert>{when.text}</Alert> : <span className="text-muted-foreground">{when.text}</span>)}
        </div>
      </div>
      <nav className="mb-8 flex gap-6 overflow-x-auto border-b max-sm:justify-between max-sm:gap-3 max-sm:text-sm" aria-label="Steps">
        {(Object.keys(STEPS) as Step[]).map((s) => (
          <button key={s} disabled={!allowed[s]} aria-current={s === step ? 'step' : undefined} onClick={() => to(s)}
            className={cn('-mb-px border-b-2 border-transparent py-2.5 max-sm:min-h-11 text-muted-foreground transition-colors enabled:hover:text-foreground disabled:opacity-50', s === step && 'border-primary font-semibold text-foreground')}>
            {STEPS[s]}
          </button>
        ))}
      </nav>
      <div className="grid gap-x-14 gap-y-10 xl:grid-cols-[minmax(0,1fr)_16rem]">
      <section aria-label={STEPS[step]} className="min-w-0">
      {step === 'investigation' ? <Investigation {...props} />
        : step === 'details' ? <Details key={d.c.status} {...props} onDelete={() => nav('/app/rejections', { replace: true })} />
        : step === 'questions' ? <Questions {...props} /> : step === 'answers' ? <Answers {...props} />
          : <ReplyStep key={d.replies.at(-1)!.id} {...props} />}
      </section>
      <Timeline d={d} to={to}>{step === 'investigation' && <Contents d={d} />}</Timeline>
      </div>
    </>
  )
}
