import { Building2, FileX2, Settings as Gear, UsersRound } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Loading, Logo } from '@/components/ui'
import { AuthProvider, useAuth } from '@/lib/hooks'
import { configured } from '@/lib/supabase'
import { startAnalytics } from '@/lib/track'
import { cn } from '@/lib/utils'
import Landing from '@/pages/Landing'

const Auth = lazy(() => import('@/pages/Auth'))
const Welcome = lazy(() => import('@/pages/Welcome'))
const Customers = lazy(() => import('@/pages/Customers'))
const Customer = lazy(() => import('@/pages/Customer'))
const Rejections = lazy(() => import('@/pages/Rejections'))
const NewRejection = lazy(() => import('@/pages/NewRejection'))
const CasePage = lazy(() => import('@/pages/case/Case'))
const People = lazy(() => import('@/pages/People'))
const Settings = lazy(() => import('@/pages/Settings'))
const Operator = lazy(() => import('@/pages/Operator'))

const NAV = [['/app', 'Customers', Building2], ['/app/rejections', 'Rejections', FileX2], ['/app/people', 'People', UsersRound], ['/app/settings', 'Settings', Gear]] as const

function Shell() {
  const { session, org, ready } = useAuth()
  const { pathname } = useLocation()
  useEffect(() => { scrollTo(0, 0) }, [pathname])
  if (ready && !session) return <Navigate to="/login" replace />
  if (ready && !org) return <Navigate to="/welcome" replace />
  return (
    <div className="md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <header className="border-b bg-[#071124] md:sticky md:top-0 md:h-dvh md:border-r md:border-b-0">
        <div className="px-4 md:py-4">
          <div className="py-3 md:mb-5 md:px-3"><Logo to="/app" /></div>
          <nav className="-mx-2 flex gap-1 overflow-x-auto pb-2 md:mx-0 md:flex-col" aria-label="Main">
            {NAV.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === '/app'} className={({ isActive }) => cn(
                'flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm whitespace-nowrap transition-colors hover:text-foreground md:px-3 md:py-2.5 md:text-base',
                isActive || (to === '/app' && pathname.startsWith('/app/customers')) ? 'bg-[#173a8a] font-medium' : 'text-muted-foreground hover:bg-muted')}>
                <Icon className="size-5 max-md:hidden" aria-hidden />{label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
        {ready ? <Suspense fallback={<Loading />}><Outlet /></Suspense> : <Loading />}
      </main>
    </div>
  )
}

export default function App() {
  useEffect(startAnalytics, [])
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
            <Route path="/o/:link" element={<Operator />} />
            <Route path="/app" element={<Shell />}>
              <Route index element={<Customers />} />
              <Route path="customers/:id" element={<Customer />} />
              <Route path="rejections" element={<Rejections />} />
              <Route path="rejections/new" element={<NewRejection />} />
              <Route path="rejections/:id" element={<CasePage />} />
              <Route path="people" element={<People />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster position="top-center" toastOptions={{ style: { fontFamily: 'inherit', fontSize: '1rem' } }} />
    </AuthProvider>
  )
}
