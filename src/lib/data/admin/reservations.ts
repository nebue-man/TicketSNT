import { callDb, DbFailure, isUuid, type DbWrite } from '@/lib/data/db'
import type { Reservation } from '@/types/database'


export interface TierStat {
  id: string
  name: string
  price: number
  capacity: number
  sold: number
  remaining: number
}

/** Tickets sold and remaining per tier. Throws DbFailure if the database can't answer. */
export async function getEventStats(eventId: string): Promise<TierStat[]> {
  if (!isUuid(eventId)) return []
  const r = await callDb<{ id: string; name: string; price: number; capacity: number; sold: number }[]>(
    'admin_get_tiers', { p_event_id: eventId })
  if (r.kind !== 'ok') throw new DbFailure('admin_get_tiers')
  return (r.data ?? []).map(t => ({ ...t, remaining: t.capacity - t.sold }))
}

/** A Reservation as the admin buyers list shows it. */
export type AdminReservation = Reservation & {
  items: { ticket_type_name: string; quantity: number }[]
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
