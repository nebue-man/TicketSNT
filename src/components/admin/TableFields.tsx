'use client'

import { NumberInput } from '@/components/NumberInput'

/** Whether a Tier comes with a table, and how many guests one admits (ADR-0008). */
export interface TableValues {
  withTables: boolean
  guestsPerTable: number
}

export const NO_TABLES: TableValues = { withTables: false, guestsPerTable: 8 }

/** The request body part for a Tier's table setting, or why it can't be sent yet. */
export function tablesBody(v: TableValues): { ok: true; body: { guestsPerTable: number | null } } | { ok: false; error: string } {
  if (!v.withTables) return { ok: true, body: { guestsPerTable: null } }
  if (!(v.guestsPerTable >= 1)) return { ok: false, error: 'Guests per table must be at least 1' }
  return { ok: true, body: { guestsPerTable: v.guestsPerTable } }
}

interface Props {
  idPrefix: string
  values: TableValues
  onChange: (patch: Partial<TableValues>) => void
  /** Switching tables on or off is refused once the Tier has bookings; the switch is disabled then. */
  locked?: boolean
}

export function TableFields({ idPrefix, values, onChange, locked = false }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <label htmlFor={`${idPrefix}-with-tables`} className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" id={`${idPrefix}-with-tables`} className="check"
          checked={values.withTables} disabled={locked}
          onChange={e => onChange({ withTables: e.target.checked })} />
        <span className="text-[15px] leading-normal">
          Comes with a table
          <span className="block meta">
            {locked
              ? 'This tier has bookings, so it can’t be switched to or from tables.'
              : 'Each ticket is one whole table for the buyer’s party. Staff type the table number when booking.'}
          </span>
        </span>
      </label>

      {values.withTables && (
        <div className="field max-w-[160px]">
          <label htmlFor={`${idPrefix}-guests`} className="label">Guests per table</label>
          <NumberInput id={`${idPrefix}-guests`} min={1} value={values.guestsPerTable}
            onChange={guestsPerTable => onChange({ guestsPerTable })} className="input tabular-nums" />
        </div>
      )}
    </div>
  )
}
