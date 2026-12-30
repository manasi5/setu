import { ArrowLeft, ChevronRight, Eye, EyeOff, Moon, Sun } from 'lucide-react'
import { type ComponentProps, type ReactNode, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { setTheme, useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'

export const Logo = ({ to = '/' }: { to?: string }) => (
  <Link to={to} className="flex items-center gap-2 text-xl font-semibold">
    <img src="/favicon.svg" alt="" width={28} height={28} />Setu
  </Link>
)

/** A person's photo, or the first letters of their name. */
export const Avatar = ({ name, photo, className }: { name: string; photo: string | null; className?: string }) =>
  photo ? <img src={photo} alt="" className={cn('size-9 shrink-0 rounded-full object-cover', className)} /> : (
    <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-sm font-medium', className)}>
      {name.trim().split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0]?.toUpperCase()).join('')}
    </span>
  )

/** Switches between dark and light. The label names the mode it switches to; without `text` only the icon shows. */
export function ThemeToggle({ text, className }: { text?: boolean; className?: string }) {
  const to = useTheme() === 'dark' ? 'light' : 'dark'
  const Icon = to === 'light' ? Sun : Moon
  const label = to === 'light' ? 'Light mode' : 'Dark mode'
  return (
    <button type="button" aria-label={label} title={text ? undefined : label} onClick={() => setTheme(to)}
      className={cn('flex min-h-11 items-center rounded-lg text-sm text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50', text ? 'gap-3 px-3' : 'w-11 justify-center', className)}>
      <Icon className={text ? 'size-4.5' : 'size-5'} aria-hidden />{text && label}
    </button>
  )
}

/** Goes to the page above this one, and says which page that is. */
export const Back = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="-ml-2 mb-3 inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"><ArrowLeft className="size-5" aria-hidden />{children}</Link>
)

/** Signing in and setting up: the factory picture fills the screen and the form sits on a solid panel. */
export const Scene = ({ back = '/', title, note, children }: { back?: string; title: string; note?: string; children: ReactNode }) => (
  <div className="relative isolate flex min-h-dvh flex-col px-4 py-6 sm:px-8 lg:px-[6vw]">
    <img src="/photos/factory.jpg" alt="" className="fixed inset-0 -z-10 size-full object-cover object-[35%_50%]" />
    <div className="flex items-center justify-between">
      <span className="rounded-lg bg-sidebar/85 px-3 py-2"><Logo /></span>
      <ThemeToggle className="bg-sidebar/85" />
    </div>
    <main className="my-auto w-full max-w-md rounded-2xl border bg-background p-6 max-lg:mx-auto max-lg:mt-8 sm:p-8 lg:ml-auto">
      <Back to={back}>Back</Back>
      <h1 className="text-3xl font-semibold">{title}</h1>
      {note && <p className="mt-1.5 text-muted-foreground">{note}</p>}
      <div className="mt-6">{children}</div>
    </main>
  </div>
)

export function Password(props: ComponentProps<typeof Input>) {
  const [shown, setShown] = useState(false)
  const Icon = shown ? EyeOff : Eye
  return (
    <div className="relative">
      <Input {...props} type={shown ? 'text' : 'password'} className="pr-12" />
      <button type="button" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"><Icon className="size-4.5" aria-hidden /></button>
    </div>
  )
}

export const Page = ({ title, action, back, children }: { title: ReactNode; action?: ReactNode; back?: { to: string; label: string }; children: ReactNode }) => (
  <>
    {back && <Back to={back.to}>{back.label}</Back>}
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
export const Row = ({ to, title, note, right, alert, extra }: { to: string; title: string; note?: string; right?: string; alert?: string; extra?: ReactNode }) => (
  <li>
    <Link to={to} className="flex items-center gap-4 px-4 py-3.5 transition-colors outline-none hover:bg-muted focus-visible:bg-muted">
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium">{title}</span>
        {note && <span className="line-clamp-2 text-sm text-muted-foreground sm:line-clamp-1">{note}</span>}
        {extra}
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
  label: string; note?: ReactNode; warn?: boolean; className?: string; children: (id: string) => ReactNode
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
