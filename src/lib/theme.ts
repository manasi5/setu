import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'
const KEY = 'setu-theme' // index.html reads the same key before the first paint
const BAR: Record<Theme, string> = { dark: '#091016', light: '#ffffff' }
const watchers = new Set<() => void>()
let now: Theme = document.documentElement.classList.contains('light') ? 'light' : 'dark'

function show(theme: Theme) {
  now = theme
  document.documentElement.classList.remove('dark', 'light')
  document.documentElement.classList.add(theme)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme])
  watchers.forEach((f) => f())
}
export function setTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme) } catch { /* storage is blocked: the choice lasts until the page closes */ }
  show(theme)
}
// Another tab changed it.
addEventListener('storage', (e) => { if (e.key === KEY) show(e.newValue === 'light' ? 'light' : 'dark') })

export const useTheme = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f) } }, () => now)
