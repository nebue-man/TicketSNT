// The Guest list gate staff can open on a Gate phone: who is admitted and who
// isn't yet, from the phone's Gate list plus its own Offline scans. Pure — no
// storage, no network.

import type { GateList, GateListItem, OfflineScan } from './gate-list'
import { guestsIn } from '@/lib/tables'

export interface GuestRow {
  reservationId: string
  buyerName: string
  guests: number             // a Table counts as its Guests per Table, as in the Door count
  ticketSummary: string      // e.g. "2× General, 1× VIP (Table A1)"
  admittedAt: string | null
}

export interface GuestList {
  notYetAdmitted: GuestRow[] // by buyer name
  admitted: GuestRow[]       // latest Admission first
  voided: GuestRow[]         // by buyer name; not counted
  counts: {
    notYetAdmitted: { reservations: number; guests: number }
    admitted: { reservations: number; guests: number }
    voided: number
  }
}

/** "2× VIP (Tables A1, A4)": a Tier's tickets with its Tables (ADR-0007). */
function summarise(i: GateListItem): string {
  const tables = i.tables ?? []
  const named = tables.length ? ` (${tables.length > 1 ? 'Tables' : 'Table'} ${tables.join(', ')})` : ''
  return `${i.quantity}× ${i.ticket_type_name}${named}`
}

const byName = (a: GuestRow, b: GuestRow) => a.buyerName.localeCompare(b.buyerName, undefined, { sensitivity: 'base' })
const tally = (rows: GuestRow[]) => ({ reservations: rows.length, guests: rows.reduce((n, r) => n + r.guests, 0) })

export function guestList(list: GateList, offlineScans: readonly OfflineScan[], query: string): GuestList {
  const scannedHere = new Map(offlineScans.map(s => [s.reservationId, s.scannedAt]))
  const notYetAdmitted: GuestRow[] = []
  const admitted: GuestRow[] = []
  const voided: GuestRow[] = []

  for (const [reservationId, entry] of Object.entries(list.reservations)) {
    const row: GuestRow = {
      reservationId,
      buyerName: entry.buyerName,
      guests: entry.items.reduce((n, i) => n + guestsIn(i), 0),
      ticketSummary: entry.items.map(summarise).join(', '),
      admittedAt: entry.admittedAt ?? scannedHere.get(reservationId) ?? null,
    }
    if (entry.void) voided.push(row)
    else if (row.admittedAt) admitted.push(row)
    else notYetAdmitted.push(row)
  }

  // Counts are the event totals; only the rows are narrowed by the search.
  const counts = { notYetAdmitted: tally(notYetAdmitted), admitted: tally(admitted), voided: voided.length }
  const found = (rows: GuestRow[]) => rows.filter(r => matches(r, query))

  return {
    notYetAdmitted: found(notYetAdmitted).sort(byName),
    admitted: found(admitted).sort((a, b) => (b.admittedAt ?? '').localeCompare(a.admittedAt ?? '')),
    voided: found(voided).sort(byName),
    counts,
  }
}

/** Matches part of the buyer name or the reservation code, in any case; "RES-" is optional. */
function matches(row: GuestRow, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return row.buyerName.toLowerCase().includes(q) || row.reservationId.toLowerCase().includes(q)
}
