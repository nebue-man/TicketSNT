'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { EventFields, type EventFieldValues } from '@/components/admin/EventFields'
import type { Event } from '@/types/database'
import { eventTimeToInput } from '@/lib/utils/event-time'

type Action = 'delete' | 'restore'

/** The confirm text for Delete or Restore (ADR-0009). */
function confirmText(action: Action, name: string): string {
  if (action === 'restore') return `Restore "${name}"? It goes back in your events list exactly as it was before.`
  return `Delete "${name}"? It leaves your events list, ticket sales stop and its gate page closes. ` +
    'Its bookings, scans and door count are kept, and you can restore it from Deleted events.\n\n' +
    'Make sure every gate phone that used offline mode has uploaded its scans first.'
}

export default function EditEventForm({ event }: { event: Event }) {
  const router = useRouter()
  const [values, setValues] = useState<EventFieldValues>({
    name: event.name,
    dateTime: eventTimeToInput(event.date_time),
    venue: event.venue,
    description: event.description,
    coverUrl: event.cover_image_url ?? '',
    maxPer: event.max_per_reservation,
    pin: event.gate_pin,
  })
  const [submitting, setSubmitting] = useState(false)
  const [busy, setBusy] = useState<Action | null>(null)
  const [error, setError] = useState('')
  const isDeleted = event.status === 'archived' // the database's name for Deleted

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const res = await fetch(`/api/admin/events/${event.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: values.name,
          date_time: values.dateTime,
          venue: values.venue,
          description: values.description,
          cover_image_url: values.coverUrl || null,
          max_per_reservation: values.maxPer,
          gate_pin: values.pin,
        }),
      })
      if (res.status === 401 || res.redirected) { setError('Admin access required. Please sign in with the admin password.'); return }
      const json = await res.json() as { ok?: boolean; error?: string }
      if (!res.ok) { setError(json.error ?? 'Failed'); return }
      router.push('/admin/events')
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function runAction(action: Action) {
    if (!window.confirm(confirmText(action, event.name))) return
    setBusy(action)
    setError('')
    try {
      const res = action === 'delete'
        ? await fetch(`/api/admin/events/${event.id}`, { method: 'DELETE' })
        : await fetch(`/api/admin/events/${event.id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action }),
          })
      if (res.status === 401 || res.redirected) { setError('Admin access required. Please sign in with the admin password.'); return }
      const json = await res.json() as { ok?: boolean; error?: string }
      if (!res.ok) { setError(json.error ?? 'Failed'); return }
      if (action === 'restore') router.refresh()
      else router.push('/admin/events')
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleSubmit} className="card p-6 sm:p-8 flex flex-col gap-6">
        <EventFields values={values} onChange={patch => setValues(v => ({ ...v, ...patch }))} />

        {error && <p className="field-error mt-0" role="alert">{error}</p>}

        <div className="flex flex-wrap gap-3 pt-6 border-t border-line">
          <button type="submit" disabled={submitting} className="btn btn-primary">
            {submitting ? 'Saving…' : 'Save changes'}
          </button>
          <button type="button" onClick={() => router.push('/admin/events')} className="btn btn-secondary">
            Cancel
          </button>
        </div>
      </form>

      <section className="card p-6 sm:p-8" aria-labelledby="event-actions-h">
        <h2 id="event-actions-h" className="h2 mb-2">{isDeleted ? 'Restore' : 'Delete'}</h2>
        <ul className="divide-y divide-line">
          {isDeleted ? (
            <ActionRow
              title="Restore event"
              text="This event is deleted. Restoring puts it back in your events list exactly as it was."
              button={busy === 'restore' ? 'Restoring…' : 'Restore event'}
              disabled={busy !== null}
              onClick={() => runAction('restore')}
            />
          ) : (
            <ActionRow
              title="Delete event"
              text="Removes it from your events list, stops ticket sales and closes its gate page. All its bookings, scans and door count are kept, and you can restore it."
              button={busy === 'delete' ? 'Deleting…' : 'Delete event'}
              disabled={busy !== null}
              onClick={() => runAction('delete')}
              danger
            />
          )}
        </ul>
      </section>
    </div>
  )
}

function ActionRow({ title, text, button, disabled, onClick, danger }: {
  title: string
  text: string
  button: string
  disabled: boolean
  onClick: () => void
  danger?: boolean
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-4 py-4">
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-medium">{title}</p>
        <p className="meta">{text}</p>
      </div>
      <button type="button" disabled={disabled} onClick={onClick}
        className={`btn btn-secondary btn-sm shrink-0 ${danger ? 'text-danger-text' : ''}`}>
        {button}
      </button>
    </li>
  )
}
