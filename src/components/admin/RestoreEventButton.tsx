'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/** Restore on the Deleted events list: brings the event back exactly as it was (ADR-0009). */
export function RestoreEventButton({ id, name }: { id: string; name: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function restore() {
    if (!window.confirm(`Restore "${name}"? It goes back in your events list exactly as it was before.`)) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`/api/admin/events/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore' }),
      })
      if (res.status === 401 || res.redirected) { setError('Admin access required.'); return }
      const json = await res.json() as { error?: string }
      if (!res.ok) { setError(json.error ?? 'Failed'); return }
      router.refresh()
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {error && <span className="field-error mt-0" role="alert">{error}</span>}
      <button type="button" onClick={restore} disabled={busy} className="btn btn-secondary btn-sm">
        {busy ? 'Restoring…' : 'Restore'}
      </button>
    </>
  )
}
