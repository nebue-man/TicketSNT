'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { NumberInput } from '@/components/NumberInput'
import { TableFields, tablesBody, NO_TABLES, type TableValues } from '@/components/admin/TableFields'

interface Props {
  eventId: string
  existingSortOrder: number
}

export function AddTierForm({ eventId, existingSortOrder }: Props) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [price, setPrice] = useState(0)
  const [capacity, setCapacity] = useState(100)
  const [tables, setTables] = useState<TableValues>(NO_TABLES)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const t = tablesBody(tables)
    if (!t.ok) { setError(t.error); return }
    setSubmitting(true)
    setError('')

    const res = await fetch(`/api/admin/events/${eventId}/tiers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, price, capacity, sort_order: existingSortOrder, ...(t.body.tables ? t.body : {}) }),
    })
    const json = await res.json() as { error?: string }
    if (!res.ok) { setError(json.error ?? 'Failed'); setSubmitting(false); return }

    setName('')
    setPrice(0)
    setCapacity(100)
    setTables(NO_TABLES)
    setSubmitting(false)
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <div className="field">
        <label htmlFor="tier-name" className="label">Tier name</label>
        <input id="tier-name" value={name} onChange={e => setName(e.target.value)}
          placeholder="e.g. VIP, General Admission" className="input" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="field">
          <label htmlFor="tier-price" className="label">{tables.withTables ? 'Price per table (LKR)' : 'Price (LKR)'}</label>
          <NumberInput id="tier-price" min={0} value={price} onChange={setPrice} className="input tabular-nums" />
        </div>
        {!tables.withTables && (
          <div className="field">
            <label htmlFor="tier-capacity" className="label">Capacity</label>
            <NumberInput id="tier-capacity" min={1} value={capacity} onChange={setCapacity} className="input tabular-nums" />
          </div>
        )}
      </div>
      <TableFields idPrefix="tier" values={tables} onChange={patch => setTables(v => ({ ...v, ...patch }))} />
      {error && <p className="field-error mt-0" role="alert">{error}</p>}
      <div>
        <button type="submit" disabled={submitting || !name.trim()} className="btn btn-primary">
          {submitting ? 'Adding…' : 'Add tier'}
        </button>
      </div>
    </form>
  )
}
