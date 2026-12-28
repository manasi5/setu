import { useEffect, useState } from 'react'
import { Act, Alert } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { numbersToCheck } from '@/lib/format'
import { fileUrl, useAction } from '@/lib/hooks'
import { api, db, must } from '@/lib/supabase'
import type { Evidence } from '@/lib/types'
import type { StepProps } from './Case'

export default function Answers({ d, refresh, to }: StepProps) {
  const { busy, go } = useAction()
  const locked = d.c.status === 'approved'
  const waiting = d.evidence.filter((e) => e.review === 'pending' && e.kind !== 'unknown').length
  const who = (e: Evidence) => d.people.find((p) => p.id === d.invites.find((i) => i.id === e.invite_id)?.operator_id)?.name ?? 'Operator'
  const write = () => go('draft', async () => {
    await api('draft', { case_id: d.c.id })
    await refresh()
    to('reply')
  })
  // A follow-up sits under the question that caused it.
  const ordered = d.questions.filter((q) => !q.parent_id).flatMap((q) => [q, ...d.questions.filter((x) => x.parent_id === q.id)])

  return (
    <div className="grid gap-8">
      {ordered.map((q) => {
        const list = d.evidence.filter((e) => e.question_id === q.id)
        return (
          <section key={q.id}>
            <h2 className="mb-2 font-semibold">{q.text_en}</h2>
            {list.length ? (
              <ul className="divide-y rounded-lg border bg-card">
                {list.map((e) => <Item key={e.id} e={e} who={who(e)} locked={locked} refresh={refresh} />)}
              </ul>
            ) : <p className="text-muted-foreground">No answer yet</p>}
          </section>
        )
      })}
      {!locked && (
        <div className="flex flex-wrap items-center gap-4">
          <Act busy={busy === 'draft'} variant={d.c.status === 'review' ? 'outline' : 'default'} onClick={write}>{d.replies.length ? 'Write the reply again' : 'Write the reply'}</Act>
          {waiting > 0 && <p className="text-muted-foreground">{waiting} {waiting === 1 ? 'answer is' : 'answers are'} not checked and won’t be used.</p>}
        </div>
      )}
    </div>
  )
}

function Item({ e, who, locked, refresh }: { e: Evidence; who: string; locked: boolean; refresh: () => Promise<void> }) {
  const { busy, go } = useAction()
  const [text, setText] = useState<string | null>(null)
  const set = (review: Evidence['review']) => go(review, async () => {
    if (review === 'accepted' && !e.text_en) throw new Error('Write what this shows in English first')
    must(await db.from('evidence').update({ review }).eq('id', e.id))
    await refresh()
  })
  const saveText = () => go('text', async () => {
    must(await db.from('evidence').update({ text_en: text!.trim() }).eq('id', e.id))
    await refresh()
    setText(null)
  })
  if (e.kind === 'unknown') return <li className="px-4 py-3"><p>Doesn’t know</p><p className="text-sm text-muted-foreground">{who}</p></li>
  const writing = text !== null || (!e.text_en && !locked)

  return (
    <li className="grid gap-3 px-4 py-4">
      {e.path && <Media path={e.path} kind={e.kind} />}
      {e.text_original && e.text_original !== e.text_en && <p className="text-muted-foreground">{e.text_original}</p>}
      {writing ? (
        <div className="grid gap-3">
          <Textarea aria-label="Answer in English" placeholder={e.kind === 'photo' ? 'What does the photo show?' : 'Write the answer in English'} maxLength={5000} value={text ?? ''} onChange={(x) => setText(x.target.value)} />
          <div className="flex gap-3">
            <Act size="sm" busy={busy === 'text'} disabled={!text?.trim()} onClick={saveText}>Save</Act>
            {e.text_en && <Button size="sm" variant="ghost" onClick={() => setText(null)}>Cancel</Button>}
          </div>
        </div>
      ) : e.text_en && <p className={e.review === 'rejected' ? 'text-muted-foreground line-through' : ''}>{e.text_en}</p>}
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted-foreground">{who}{e.text_edited && ', English text by you'}</p>
        {e.review === 'pending' && numbersToCheck(e) && <Alert>Listen and check the numbers</Alert>}
        {e.clear === false && e.review === 'pending' && <Alert>Not clear</Alert>}
        {!locked && !writing && (e.review === 'pending' ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => setText(e.text_en)}>Edit</Button>
            <Act size="sm" variant="outline" busy={busy === 'rejected'} onClick={() => set('rejected')}>Don’t use</Act>
            <Act size="sm" busy={busy === 'accepted'} onClick={() => set('accepted')}>Accept</Act>
          </>
        ) : (
          <>
            <span className="text-sm">{e.review === 'accepted' ? 'Accepted' : 'Not used'}</span>
            <Act size="sm" variant="ghost" busy={busy === 'pending'} onClick={() => set('pending')}>Undo</Act>
          </>
        ))}
      </div>
    </li>
  )
}

function Media({ path, kind }: { path: string; kind: Evidence['kind'] }) {
  const [url, setUrl] = useState('')
  useEffect(() => { fileUrl(path).then(setUrl, () => {}) }, [path])
  if (kind === 'voice') return url ? <audio controls src={url} className="h-12 w-full max-w-md" /> : <Skeleton className="h-12 w-full max-w-md" />
  return (
    <a href={url || undefined} target="_blank" rel="noreferrer" className="block h-56 w-fit min-w-40">
      {url ? <img src={url} alt="Sent by the operator" className="h-full rounded-md object-contain" /> : <Skeleton className="h-full w-72" />}
    </a>
  )
}
