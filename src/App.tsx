import { Building2, FileX2, LayoutList, Settings as Gear, Smartphone, UsersRound } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Avatar, Loading, Logo, ThemeToggle } from '@/components/ui'
import { AuthProvider, useAuth } from '@/lib/hooks'
import { configured } from '@/lib/supabase'
import { useTheme } from '@/lib/theme'
import { startAnalytics } from '@/lib/track'
import { cn } from '@/lib/utils'
import Landing from '@/pages/Landing'

const Auth = lazy(() => import('@/pages/Auth'))
const Welcome = lazy(() => import('@/pages/Welcome'))
const CommandCentre = lazy(() => import('@/pages/CommandCentre'))
const Customers = lazy(() => import('@/pages/Customers'))
const Customer = lazy(() => import('@/pages/Customer'))
const Rejections = lazy(() => import('@/pages/Rejections'))
const NewRejection = lazy(() => import('@/pages/NewRejection'))
const CasePage = lazy(() => import('@/pages/case/Case'))
const People = lazy(() => import('@/pages/People'))
const Profile = lazy(() => import('@/pages/Profile'))
const Settings = lazy(() => import('@/pages/Settings'))
const Mobile = lazy(() => import('@/pages/Mobile'))
const Operator = lazy(() => import('@/pages/Operator'))

// The last word is the short label for the phone's bottom bar.
const NAV = [['/app', 'Command Centre', LayoutList, 'Home'], ['/app/customers', 'Customers', Building2], ['/app/rejections', 'Rejections', FileX2], ['/app/people', 'People', UsersRound], ['/app/settings', 'Settings', Gear]] as const

/** A sidebar on a computer. On a phone, a top bar with the person's photo and a bottom bar within thumb reach. */
function Shell() {
  const { session, org, profile, ready } = useAuth()
  const { pathname } = useLocation()
  useEffect(() => { scrollTo(0, 0) }, [pathname])
  if (ready && !session) return <Navigate to="/" replace />
  if (ready && !org) return <Navigate to="/welcome" replace />
  const name = profile?.full_name ?? ''
  return (
    <div className="md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <header className="sticky top-0 z-30 border-b bg-sidebar pt-[env(safe-area-inset-top)] md:h-dvh md:border-r md:border-b-0">
        <div className="flex h-14 items-center justify-between px-4 md:h-full md:flex-col md:items-stretch md:justify-start md:py-4">
          <div className="md:mb-5 md:px-3 md:py-3"><Logo to="/app" /></div>
          <nav className="flex flex-col gap-1 max-md:hidden" aria-label="Main">
            {NAV.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === '/app'} className={({ isActive }) => cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors hover:text-foreground',
                isActive ? 'bg-secondary font-medium' : 'text-muted-foreground hover:bg-muted')}>
                <Icon className="size-4.5" aria-hidden />{label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-1 md:mt-auto md:flex-col md:items-stretch">
          <ThemeToggle className="md:hidden" />
          <Link to="/mobile" className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-md:hidden"><Smartphone className="size-4.5" aria-hidden />Phone view</Link>
          <ThemeToggle text className="max-md:hidden" />
          {org && (
            <NavLink to="/app/profile" aria-label="Your profile" className={({ isActive }) => cn(
              'flex min-h-11 items-center gap-3 rounded-lg transition-colors hover:bg-muted md:px-3 md:py-2', isActive && 'md:bg-secondary')}>
              <Avatar name={name} photo={profile?.photo ?? null} />
              <span className="min-w-0 max-md:hidden">
                <span className="block truncate text-sm font-medium">{name}</span>
                <span className="block truncate text-sm text-muted-foreground">{org.name}</span>
              </span>
            </NavLink>
          )}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 max-md:pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-8 md:py-10">
        {ready ? <Suspense fallback={<Loading />}><Outlet /></Suspense> : <Loading />}
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        {NAV.map(([to, label, Icon, short]) => (
          <NavLink key={to} to={to} end={to === '/app'} className={({ isActive }) => cn(
            'flex h-16 flex-col items-center justify-center gap-1 text-xs transition-colors', isActive ? 'font-medium text-primary-soft' : 'text-muted-foreground')}>
            <Icon className="size-5" aria-hidden />{short ?? label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export default function App() {
  useEffect(startAnalytics, [])
  const theme = useTheme()
  if (!configured) {
    return <p className="p-8">Setu is not connected to its database yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</p>
  }
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Auth key="login" mode="login" />} />
            <Route path="/signup" element={<Auth key="signup" mode="signup" />} />
            <Route path="/forgot" element={<Auth key="forgot" mode="forgot" />} />
            <Route path="/reset" element={<Auth key="reset" mode="reset" />} />
            <Route path="/welcome" element={<Welcome />} />
            <Route path="/mobile" element={<Mobile />} />
            <Route path="/o/:link" element={<Operator />} />
            <Route path="/app" element={<Shell />}>
              <Route index element={<CommandCentre />} />
              <Route path="customers" element={<Customers />} />
              <Route path="customers/:id" element={<Customer />} />
              <Route path="rejections" element={<Rejections />} />
              <Route path="rejections/new" element={<NewRejection />} />
              <Route path="rejections/:id" element={<CasePage />} />
              <Route path="people" element={<People />} />
              <Route path="profile" element={<Profile />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster theme={theme} position="top-center" toastOptions={{ style: { fontFamily: 'inherit', fontSize: '1rem' } }} />
    </AuthProvider>
  )
}
