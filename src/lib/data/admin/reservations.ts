import { createAdminClient } from '@/lib/supabase/admin'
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

// A table query, not a database function, so callDb can't cover it without new
// SQL (a migration). Left on the query builder for now (ADR-0006).
/** A Reservation as the admin buyers list shows it. */
export type AdminReservation = Reservation & {
  items: { ticket_type_name: string; quantity: number }[]
  admitted: boolean // has an Admission (a Scan), from any gate or the box office
}

/** Every Reservation for the event, newest first. The page searches them (buyers-list). */
export async function getReservationsForEvent(eventId: string): Promise<AdminReservation[]> {
  if (!isUuid(eventId)) return []
  const supabase = createAdminClient()

  const query = supabase
    .from('reservations')
    .select(`
      *,
      reservation_items (
        quantity,
        ticket_types ( name )
      ),
      scan_logs ( id )
    `)
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })

  const { data, error } = await query
  if (error) {
    console.error('[db] reservations query failed:', error.message)
    throw new DbFailure('reservations query')
  }
  if (!data) return []

  return (data as Record<string, unknown>[]).map(r => {
    const rawItems = r.reservation_items as { quantity: number; ticket_types: { name: string } | null }[] | null
    const items = (rawItems ?? []).map(i => ({
      ticket_type_name: i.ticket_types?.name ?? '(deleted)',
      quantity: i.quantity,
    }))
    // One Scan at most per Reservation (unique), so the API gives an object or null.
    const scan = r.scan_logs
    const admitted = Array.isArray(scan) ? scan.length > 0 : scan != null
    return { ...(r as unknown as Reservation), items, admitted }
  })
}

export async function voidReservation(id: string): Promise<DbWrite> {
  const r = await callDb('admin_void_reservation', { p_id: id })
  return r.kind === 'ok' ? { ok: true } : { ok: false, reason: 'failed' }
}
