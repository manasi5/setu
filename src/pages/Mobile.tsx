import { Monitor } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'

/** Setu at phone size, for a computer. It is the real app in a frame, so it always matches what a phone shows. On a phone, the app itself opens. */
export default function Mobile() {
  const [phone] = useState(() => matchMedia('(max-width: 599px), (pointer: coarse) and (max-height: 500px)').matches)
  if (phone) return <Navigate to="/login" replace />
  return (
    <main className="relative grid h-dvh place-items-center bg-accent p-5">
      <h1 className="sr-only">Setu on a phone</h1>
      <div className="absolute top-5 left-5"><Link to="/app" className={buttonVariants({ variant: 'outline' })}><Monitor aria-hidden /><span className="max-md:sr-only">Full screen</span></Link></div>
      {/* Opens the app for someone signed in, and the sign-in page for anyone else. */}
      <iframe src="/login" title="Setu phone view" className="h-[min(844px,calc(100dvh-2.5rem))] w-[390px] rounded-[36px] border bg-background shadow-2xl" />
    </main>
  )
}
