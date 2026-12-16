'use client'

import { NumberInput } from '@/components/NumberInput'
import { parseTableList } from '@/lib/tables'

/** What the admin has typed for a Tier's Tables (ADR-0007). */
export interface TableValues {
  withTables: boolean
  list: string          // the Tables as typed: "A1-A10, B1"
  guestsPerTable: number
}

export const NO_TABLES: TableValues = { withTables: false, list: '', guestsPerTable: 8 }

/**
 * The request body part for a Tier's Tables, or why it can't be sent yet.
 * Turning Tables off sends tables: null.
 */
export function tablesBody(v: TableValues): { ok: true; body: { tables: string[] | null; guestsPerTable: number | null } } | { ok: false; error: string } {
  if (!v.withTables) return { ok: true, body: { tables: null, guestsPerTable: null } }
  const parsed = parseTableList(v.list)
  if (!parsed.ok) return { ok: false, error: parsed.error }
  if (!(v.guestsPerTable >= 1)) return { ok: false, error: 'Guests per table must be at least 1' }
  return { ok: true, body: { tables: parsed.labels, guestsPerTable: v.guestsPerTable } }
}

interface Props {
  idPrefix: string
  values: TableValues
  onChange: (patch: Partial<TableValues>) => void
  /** Turning Tables off is refused while any is taken; the switch is disabled then. */
  locked?: boolean
}

export function TableFields({ idPrefix, values, onChange, locked = false }: Props) {
  const parsed = values.withTables && values.list.trim() ? parseTableList(values.list) : null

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
              ? 'Some tables are taken, so this tier keeps its tables.'
              : 'Each ticket is one whole table for the buyer’s party, given automatically.'}
          </span>
        </span>
      </label>

      {values.withTables && (
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <div className="field">
            <label htmlFor={`${idPrefix}-tables`} className="label">Tables, in the order they’re given out</label>
            <textarea id={`${idPrefix}-tables`} rows={2} className="input mono"
              value={values.list} onChange={e => onChange({ list: e.target.value })}
              placeholder="A1-A10, B1, B2"
              aria-describedby={`${idPrefix}-tables-hint`}
              aria-invalid={parsed && !parsed.ok ? true : undefined} />
            <p id={`${idPrefix}-tables-hint`} className={parsed && !parsed.ok ? 'field-error' : 'hint'} role={parsed && !parsed.ok ? 'alert' : undefined}>
              {parsed
                ? parsed.ok ? `${parsed.labels.length} ${parsed.labels.length === 1 ? 'table' : 'tables'}: this tier’s capacity` : parsed.error
                : 'Separate with commas. A1-A10 lists A1 to A10.'}
            </p>
          </div>
          <div className="field">
            <label htmlFor={`${idPrefix}-guests`} className="label">Guests per table</label>
            <NumberInput id={`${idPrefix}-guests`} min={1} value={values.guestsPerTable}
              onChange={guestsPerTable => onChange({ guestsPerTable })} className="input tabular-nums" />
          </div>
        </div>
      )}
    </div>
  )
}
