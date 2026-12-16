'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { TicketType } from '@/types/database'
import { NumberInput } from '@/components/NumberInput'
import { TableFields, tablesBody, NO_TABLES, type TableValues } from '@/components/admin/TableFields'
import type { AdminTable } from '@/lib/data/admin/tiers'

interface Props {
  tiers: TicketType[]
  tables: AdminTable[]
  eventId: string
}

export function TiersList({ tiers, tables, eventId }: Props) {
  const router = useRouter()

  if (tiers.length === 0) {
    return (
      <div className="card p-6">
        <p className="meta">No tiers yet. Add the first one below.</p>
      </div>
    )
  }

  return (
    <ul className="flex flex-col gap-3">
      {tiers.map(tier => (
        <TierRow key={tier.id} tier={tier} tables={tables.filter(t => t.ticketTypeId === tier.id)}
          eventId={eventId} onRefresh={() => router.refresh()} />
      ))}
    </ul>
  )
}

function tableValuesOf(tier: TicketType, tables: AdminTable[]): TableValues {
  return tier.guests_per_table
    ? { withTables: true, list: tables.map(t => t.label).join(', '), guestsPerTable: tier.guests_per_table }
    : NO_TABLES
}

function TierRow({ tier, tables, eventId, onRefresh }: {
  tier: TicketType; tables: AdminTable[]; eventId: string; onRefresh: () => void
}) {
  const isTableTier = tier.guests_per_table !== null
  const anyTaken = tables.some(t => t.reservationId)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(tier.name)
  const [price, setPrice] = useState(tier.price)
  const [capacity, setCapacity] = useState(tier.capacity)
  const [tableValues, setTableValues] = useState<TableValues>(() => tableValuesOf(tier, tables))
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [err, setErr] = useState('')

  async function handleSave() {
    const t = tablesBody(tableValues)
    if (!t.ok) { setErr(t.error); return }
    setSaving(true)
    setErr('')
    // Tables first: a table Tier's capacity is its number of Tables (ADR-0007), and
    // turning Tables off must happen before a new standing capacity can be saved.
    if (tableValues.withTables || isTableTier) {
      const tRes = await fetch(`/api/admin/events/${eventId}/tiers/${tier.id}/tables`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(t.body),
      })
      const tJson = await tRes.json() as { error?: string }
      if (!tRes.ok) { setErr(tJson.error ?? 'Failed'); setSaving(false); return }
    }
    const res = await fetch(`/api/admin/events/${eventId}/tiers/${tier.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tableValues.withTables ? { name, price } : { name, price, capacity }),
    })
    const json = await res.json() as { error?: string }
    if (!res.ok) { setErr(json.error ?? 'Failed'); setSaving(false); onRefresh(); return }
    setEditing(false)
    setSaving(false)
    onRefresh()
  }

  async function handleDelete() {
    if (!confirm(`Delete tier "${tier.name}"?`)) return
    setDeleting(true)
    const res = await fetch(`/api/admin/events/${eventId}/tiers/${tier.id}`, { method: 'DELETE' })
    const json = await res.json() as { error?: string }
    if (!res.ok) { setErr(json.error ?? 'Failed'); setDeleting(false); return }
    setDeleting(false)
    onRefresh()
  }

  const pct = tier.capacity > 0 ? Math.min(100, Math.round((tier.sold / tier.capacity) * 100)) : 0

  if (editing) {
    return (
      <li className="card p-6" style={{ borderColor: 'var(--color-accent)' }}>
        <div className="grid gap-4 sm:grid-cols-[1fr_140px_140px] mb-6">
          <div className="field">
            <label htmlFor={`tier-${tier.id}-name`} className="label">Name</label>
            <input id={`tier-${tier.id}-name`} value={name} onChange={e => setName(e.target.value)} className="input" />
          </div>
          <div className="field">
            <label htmlFor={`tier-${tier.id}-price`} className="label">{tableValues.withTables ? 'Price per table (LKR)' : 'Price (LKR)'}</label>
            <NumberInput id={`tier-${tier.id}-price`} min={0} value={price} onChange={setPrice} className="input tabular-nums" />
          </div>
          {!tableValues.withTables && (
            <div className="field">
              <label htmlFor={`tier-${tier.id}-capacity`} className="label">Capacity</label>
              <NumberInput id={`tier-${tier.id}-capacity`} min={Math.max(1, tier.sold)} value={capacity} onChange={setCapacity} className="input tabular-nums" />
            </div>
          )}
        </div>
        <div className="mb-6">
          <TableFields idPrefix={`tier-${tier.id}`} values={tableValues} locked={anyTaken}
            onChange={patch => setTableValues(v => ({ ...v, ...patch }))} />
        </div>
        {err && <p className="field-error mt-0 mb-4" role="alert">{err}</p>}
        <div className="flex gap-2">
          <button onClick={handleSave} disabled={saving} className="btn btn-primary btn-sm">
            {saving ? 'Saving…' : 'Save tier'}
          </button>
          <button
            onClick={() => { setName(tier.name); setPrice(tier.price); setCapacity(tier.capacity); setTableValues(tableValuesOf(tier, tables)); setEditing(false); setErr('') }}
            className="btn btn-secondary btn-sm"
          >
            Cancel
          </button>
        </div>
      </li>
    )
  }

  return (
    <li className="card flex flex-wrap items-center justify-between gap-4 px-6 py-5">
      <div className="min-w-0">
        <p className="h3">{tier.name}</p>
        <p className="meta">
          LKR {tier.price.toLocaleString()}{isTableTier && <> per table · up to {tier.guests_per_table} guests each</>}
        </p>
        {isTableTier && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`${tier.name} tables`}>
            {tables.map(t => (
              <li key={t.label} title={t.reservationId ? `Taken by ${t.reservationId}` : 'Free'}
                className={`mono inline-flex items-center h-7 px-2.5 rounded-full text-[13px] ${t.reservationId ? 'bg-accent text-accent-ink' : 'bg-surface-2'}`}>
                {t.label}<span className="sr-only">{t.reservationId ? `, taken by ${t.reservationId}` : ', free'}</span>
              </li>
            ))}
          </ul>
        )}
        {err && <p className="field-error mt-1" role="alert">{err}</p>}
      </div>
      <div className="flex items-center gap-6">
        <div className="text-right min-w-[96px]">
          <p className="tabular-nums font-medium">{tier.sold} / {tier.capacity}{isTableTier && <span className="meta"> tables</span>}</p>
          <div className="meter mt-2">
            <span data-tone={pct >= 90 ? 'warn' : undefined} style={{ transform: `scaleX(${pct / 100})` }} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setEditing(true)} className="btn btn-secondary btn-sm">Edit</button>
          <button onClick={handleDelete} disabled={deleting || tier.sold > 0}
            title={tier.sold > 0 ? 'Cannot delete a tier with existing bookings' : undefined}
            className="btn btn-secondary btn-sm text-danger-text">
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </li>
  )
}
