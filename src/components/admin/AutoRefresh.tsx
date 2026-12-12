'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Re-reads the page from the server every `everyMs` while the tab is visible,
 * and straight away when the admin comes back to it. Typing and scroll stay.
 */
export function AutoRefresh({ everyMs }: { everyMs: number }) {
  const router = useRouter()

  useEffect(() => {
    const refreshIfVisible = () => { if (document.visibilityState === 'visible') router.refresh() }
    const timer = setInterval(refreshIfVisible, everyMs)
    document.addEventListener('visibilitychange', refreshIfVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [router, everyMs])

  return null
}
