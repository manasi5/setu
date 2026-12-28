import { ChevronRight } from 'lucide-react'
import { type ComponentProps, type ReactNode, useId } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export const Logo = ({ to = '/' }: { to?: string }) => (
  <Link to={to} className="flex items-center gap-2 text-xl font-semibold">
    <img src="/favicon.svg" alt="" width={28} height={28} />Setu
  </Link>
)

export const Page = ({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) => (
  <>
    <div className="mb-6 flex min-h-10 items-center justify-between gap-4">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {action}
    </div>
    {children}
  </>
)

export const List = ({ children }: { children: ReactNode }) => (
  <ul className="divide-y overflow-hidden rounded-lg border bg-card">{children}</ul>
)

/** The whole row is the link. A badge appears only when something is wrong. */
export const Row = ({ to, title, note, right, alert }: { to: string; title: string; note?: string; right?: string; alert?: string }) => (
  <li>
    <Link to={to} className="flex items-center gap-4 px-4 py-3.5 transition-colors outline-none hover:bg-muted focus-visible:bg-muted">
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium">{title}</span>
        {note && <span className="line-clamp-2 text-sm text-muted-foreground sm:line-clamp-1">{note}</span>}
      </span>
      {alert ? <Alert>{alert}</Alert> : right && <span className="shrink-0 text-sm text-muted-foreground">{right}</span>}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  </li>
)

export const Alert = ({ children }: { children: ReactNode }) => (
  <span className="shrink-0 rounded-full bg-warn-soft px-2.5 py-0.5 text-sm font-medium text-warn">{children}</span>
)

/** The one loading state: shaped like the list that replaces it. */
export const Loading = ({ error, retry }: { error?: string; retry?: () => void }) =>
  error ? (
    <div className="rounded-lg border bg-card p-6">
      <p className="mb-4">{error}</p>
      {retry && <Button variant="outline" onClick={retry}>Try again</Button>}
    </div>
  ) : (
    <div className="divide-y rounded-lg border bg-card" role="status" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="px-4 py-3.5"><Skeleton className="my-1 h-4 w-48" /><Skeleton className="mt-2.5 h-3.5 w-32" /></div>
      ))}
    </div>
  )

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="rounded-lg border bg-card px-6 py-12 text-center">
    <p className="font-medium">{title}</p>
    {children && <div className="mt-4 flex flex-wrap justify-center gap-3">{children}</div>}
  </div>
)

export function Field({ label, note, warn, children, className }: {
  label: string; note?: string; warn?: boolean; className?: string; children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className={cn('grid content-start gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {note && <p className={cn('text-sm', warn ? 'text-warn' : 'text-muted-foreground')}>{note}</p>}
    </div>
  )
}

export function Pick({ id, value, onChange, options, placeholder, className }: {
  id?: string; value: string; onChange: (v: string) => void; options: Record<string, string>; placeholder?: string; className?: string
}) {
  return (
    <Select value={value || null} onValueChange={(v) => v && onChange(String(v))} items={options}>
      <SelectTrigger id={id} className={cn('w-full', className)}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        {Object.entries(options).map(([v, text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

/** Keeps its width while working, so nothing around it moves. */
export const Act = ({ busy, children, ...props }: ComponentProps<typeof Button> & { busy?: boolean }) => (
  <Button {...props} disabled={busy || props.disabled} aria-busy={busy}>
    <span className={cn('inline-flex items-center gap-2', busy && 'invisible')}>{children}</span>
    {busy && <span className="absolute size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
  </Button>
)
