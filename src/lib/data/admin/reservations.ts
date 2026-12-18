import { callDb, DbFailure, isUuid, type DbWrite } from '@/lib/data/db'
import type { Reservation } from '@/types/database'
import type { TicketLine } from '@/lib/tables'
import type { BuyersSheetData } from '@/lib/admin/buyers-sheet'

export interface TierStat {
  id: string
  name: string
  price: number
  capacity: number
  sold: number
  remaining: number
  guests_per_table: number | null // a table Tier: counts are Tables (ADR-0007)
}

/** Tickets sold and remaining per tier. Throws DbFailure if the database can't answer. */
export async function getEventStats(eventId: string): Promise<TierStat[]> {
  if (!isUuid(eventId)) return []
  const r = await callDb<{ id: string; name: string; price: number; capacity: number; sold: number; guests_per_table?: number | null }[]>(
    'admin_get_tiers', { p_event_id: eventId })
  if (r.kind !== 'ok') throw new DbFailure('admin_get_tiers')
  return (r.data ?? []).map(t => ({ ...t, guests_per_table: t.guests_per_table ?? null, remaining: t.capacity - t.sold }))
}

/** A Reservation as the admin buyers list shows it. */
export type AdminReservation = Reservation & {
  items: TicketLine[] // each Tier's tickets, with its Tables (ADR-0007)
  admitted: boolean // has an Admission (a Scan), from any gate or the box office
}

/**
 * Every Reservation for the event, newest first (migration 0013). The page
 * searches them (buyers-list). Throws DbFailure if the database can't answer.
 */
export async function getReservationsForEvent(eventId: string): Promise<AdminReservation[]> {
  if (!isUuid(eventId)) return []
  const r = await callDb<AdminReservation[]>('admin_get_reservations', { p_event_id: eventId })
  if (r.kind !== 'ok') throw new DbFailure('admin_get_reservations')
  return Array.isArray(r.data) ? r.data : []
}

export async function voidReservation(id: string): Promise<DbWrite> {
  const r = await callDb('admin_void_reservation', { p_id: id })
  return r.kind === 'ok' ? { ok: true } : { ok: false, reason: 'failed' }
}

/**
 * What the Buyers sheet needs: every Tier and each active Reservation's
 * tickets per Tier (migration 0018, ADR-0010). Throws DbFailure if the
 * database can't answer.
 */
export async function getBuyersSheetData(eventId: string): Promise<BuyersSheetData> {
  if (!isUuid(eventId)) return { tiers: [], lines: [] }
  const r = await callDb<BuyersSheetData>('admin_get_buyers_sheet', { p_event_id: eventId })
  if (r.kind !== 'ok') throw new DbFailure('admin_get_buyers_sheet')
  return { tiers: r.data?.tiers ?? [], lines: r.data?.lines ?? [] }
}
