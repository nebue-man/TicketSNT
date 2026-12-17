import { callDb, DbFailure, isUuid, type DbWrite } from '@/lib/data/db'
import type { TicketType } from '@/types/database'

/** An event's tiers in display order. Throws DbFailure if the database can't answer. */
export async function getTiersForEvent(eventId: string): Promise<TicketType[]> {
  if (!isUuid(eventId)) return []
  const r = await callDb<TicketType[]>('admin_get_tiers', { p_event_id: eventId })
  if (r.kind !== 'ok') throw new DbFailure('admin_get_tiers')
  return r.data ?? []
}

export async function createTier(eventId: string, tier: {
  name: string; price: number; capacity: number; sort_order: number
}): Promise<{ ok: true; id: string } | { ok: false; reason: 'failed' }> {
  const r = await callDb<string>('admin_create_tier', {
    p_event_id:   eventId,
    p_name:       tier.name,
    p_price:      tier.price,
    p_capacity:   tier.capacity,
    p_sort_order: tier.sort_order,
  })
  return r.kind === 'ok' && typeof r.data === 'string' ? { ok: true, id: r.data } : { ok: false, reason: 'failed' }
}

/** Changes only the fields in `patch`. Not atomic: reads the tier, then writes it back (candidate #3). */
export async function updateTier(id: string, patch: {
  name?: string; price?: number; capacity?: number
}): Promise<DbWrite<'not_found'> | { ok: false; reason: 'capacity_too_low'; sold: number }> {
  if (!isUuid(id)) return { ok: false, reason: 'not_found' }
  const read = await callDb<TicketType[]>('admin_get_tier', { p_id: id })
  if (read.kind !== 'ok') return { ok: false, reason: 'failed' }
  const current = read.data?.[0]
  if (!current) return { ok: false, reason: 'not_found' }

  const r = await callDb<string | null>('admin_update_tier', {
    p_id:       id,
    p_name:     patch.name     ?? current.name,
    p_price:    patch.price    ?? current.price,
    p_capacity: patch.capacity ?? current.capacity,
  })
  if (r.kind !== 'ok') return { ok: false, reason: 'failed' }
  // admin_update_tier answers 'capacity_too_low:<sold>' rather than raising.
  if (typeof r.data === 'string' && r.data.startsWith('capacity_too_low:')) {
    return { ok: false, reason: 'capacity_too_low', sold: Number(r.data.split(':')[1]) || 0 }
  }
  if (r.data === 'ok') return { ok: true }
  console.error('[admin_update_tier] unexpected answer:', r.data)
  return { ok: false, reason: 'failed' }
}

/** Removes a tier. Refused once any Reservation includes it (the database calls this 'has_bookings'). */
export async function deleteTier(id: string): Promise<DbWrite<'not_found' | 'has_bookings'>> {
  if (!isUuid(id)) return { ok: false, reason: 'not_found' }
  const r = await callDb<string | null>('admin_delete_tier', { p_id: id })
  if (r.kind !== 'ok') return { ok: false, reason: 'failed' }
  if (r.data === 'has_bookings') return { ok: false, reason: 'has_bookings' }
  if (r.data === 'ok') return { ok: true }
  console.error('[admin_delete_tier] unexpected answer:', r.data)
  return { ok: false, reason: 'failed' }
}

/** Why a Tier couldn't be switched to or from coming with a table (ADR-0008). */
export type SetGuestsRefusal = { reason: 'not_found' | 'invalid_guests' | 'has_bookings' }

/**
 * Makes a Tier come with a table, admitting up to `guestsPerTable` per ticket, or
 * (null) a standing Tier. Its capacity isn't touched. Switching on or off is
 * refused once any Reservation includes the Tier.
 */
export async function setTierGuests(
  tierId: string,
  guestsPerTable: number | null,
): Promise<{ ok: true } | ({ ok: false } & SetGuestsRefusal) | { ok: false; reason: 'failed' }> {
  if (!isUuid(tierId)) return { ok: false, reason: 'not_found' }
  const r = await callDb<string | null>('admin_set_tier_guests', { p_tier_id: tierId, p_guests_per_table: guestsPerTable })
  if (r.kind !== 'ok') return { ok: false, reason: 'failed' }
  if (r.data === 'ok') return { ok: true }
  if (r.data === 'not_found' || r.data === 'invalid_guests' || r.data === 'has_bookings') return { ok: false, reason: r.data }
  console.error('[admin_set_tier_guests] unexpected answer:', r.data)
  return { ok: false, reason: 'failed' }
}
