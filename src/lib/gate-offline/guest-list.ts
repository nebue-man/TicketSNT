// The Guest list gate staff can open on a Gate phone: who is admitted and who
// isn't yet, from the phone's Gate list plus its own Offline scans. Pure — no
// storage, no network.

import type { GateList, OfflineScan } from './gate-list'

export interface GuestRow {
  reservationId: string
  buyerName: string
  tickets: number
  ticketSummary: string      // e.g. "2× General, 1× VIP"
  admittedAt: string | null
}

export interface GuestList {
  notYetAdmitted: GuestRow[] // by buyer name
  admitted: GuestRow[]       // latest Admission first
  voided: GuestRow[]         // by buyer name; not counted as tickets
  counts: {
    notYetAdmitted: { reservations: number; tickets: number }
    admitted: { reservations: number; tickets: number }
    voided: number
  }
}

const byName = (a: GuestRow, b: GuestRow) => a.buyerName.localeCompare(b.buyerName, undefined, { sensitivity: 'base' })
const tally = (rows: GuestRow[]) => ({ reservations: rows.length, tickets: rows.reduce((n, r) => n + r.tickets, 0) })

export function guestList(list: GateList, offlineScans: readonly OfflineScan[], query: string): GuestList {
  const scannedHere = new Map(offlineScans.map(s => [s.reservationId, s.scannedAt]))
  const notYetAdmitted: GuestRow[] = []
  const admitted: GuestRow[] = []
  const voided: GuestRow[] = []

  for (const [reservationId, entry] of Object.entries(list.reservations)) {
    const row: GuestRow = {
      reservationId,
      buyerName: entry.buyerName,
      tickets: entry.items.reduce((n, i) => n + i.quantity, 0),
      ticketSummary: entry.items.map(i => `${i.quantity}× ${i.ticket_type_name}`).join(', '),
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
