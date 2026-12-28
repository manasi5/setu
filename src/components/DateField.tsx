import { Popover } from '@base-ui/react/popover'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { type KeyboardEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '@/components/ui/button'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const parse = (s: string) => new Date(`${s}T00:00:00`)
const move = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)
/** The same day in another month, or that month's last day. */
const jump = (d: Date, months: number) => new Date(d.getFullYear(), d.getMonth() + months, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth() + months + 1, 0).getDate()))
const KEYS: Record<string, (d: Date) => Date> = {
  ArrowLeft: (d) => move(d, -1), ArrowRight: (d) => move(d, 1), ArrowUp: (d) => move(d, -7), ArrowDown: (d) => move(d, 7),
  PageUp: (d) => jump(d, -1), PageDown: (d) => jump(d, 1),
}

/** Setu's own calendar, so a date looks and works the same in every browser. The value is YYYY-MM-DD, or '' for none. */
export function DateField({ value, onChange, className, ...props }: { id?: string; value: string; onChange: (v: string) => void; className?: string; 'aria-label'?: string; 'data-field'?: string }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(() => new Date())
  const grid = useRef<HTMLDivElement>(null)
  const today = iso(new Date())
  const first = new Date(at.getFullYear(), at.getMonth(), 1)
  const start = move(first, -((first.getDay() + 6) % 7)) // weeks begin on Monday
  const pick = (v: string) => { onChange(v); setOpen(false) }
  const keys = (e: KeyboardEvent) => {
    if (!KEYS[e.key]) return
    e.preventDefault()
    const next = KEYS[e.key](at)
    flushSync(() => setAt(next)) // drawn now, so a quick Enter picks the new day
    grid.current?.querySelector<HTMLElement>(`[data-day="${iso(next)}"]`)?.focus()
  }
  return (
    <Popover.Root open={open} onOpenChange={(o) => { if (o) setAt(value ? parse(value) : new Date()); setOpen(o) }}>
      <Popover.Trigger {...props} value={value} className={cn(
        'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-left text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-expanded:border-ring md:text-sm dark:bg-input/30', className)}>
        <span className={value ? '' : 'text-muted-foreground'}>{value ? date(value) : 'Choose a date'}</span>
        <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="start" className="z-50">
          <Popover.Popup initialFocus={() => grid.current?.querySelector<HTMLElement>('[tabindex="0"]') ?? true} aria-label="Calendar" className="w-76 rounded-xl border bg-popover p-3 text-popover-foreground shadow-md outline-none">
            <div className="mb-2 flex items-center justify-between">
              <Button type="button" variant="ghost" size="icon" aria-label="Previous month" onClick={() => setAt(jump(at, -1))}><ChevronLeft /></Button>
              <p className="font-medium" aria-live="polite">{at.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
              <Button type="button" variant="ghost" size="icon" aria-label="Next month" onClick={() => setAt(jump(at, 1))}><ChevronRight /></Button>
            </div>
            <div className="grid grid-cols-7 text-center text-sm text-muted-foreground" aria-hidden>{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d} className="py-1">{d}</span>)}</div>
            {/* Always six weeks, so the calendar keeps its height from month to month. */}
            <div ref={grid} className="grid grid-cols-7" onKeyDown={keys}>
              {Array.from({ length: 42 }, (_, n) => {
                const d = move(start, n), v = iso(d)
                return (
                  <button key={v} type="button" data-day={v} tabIndex={v === iso(at) ? 0 : -1} aria-label={date(v)} aria-pressed={v === value} aria-current={v === today ? 'date' : undefined} onClick={() => pick(v)}
                    className={cn('grid h-10 place-items-center rounded-lg text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50', d.getMonth() !== at.getMonth() && 'text-muted-foreground/60',
                      v === today && 'font-semibold text-primary-soft', v === value && 'bg-primary text-primary-foreground hover:bg-primary')}>{d.getDate()}</button>
                )
              })}
            </div>
            <div className="mt-2 flex justify-between border-t pt-2">
              <Button type="button" variant="ghost" size="sm" disabled={!value} onClick={() => pick('')}>Clear</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => pick(today)}>Today</Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
