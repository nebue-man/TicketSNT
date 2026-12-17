import { callDb } from '@/lib/data/db'
import { generateReservationId } from '@/lib/utils/reservation-id'
import type { ReservationInput } from '@/lib/utils/validate-reservation'
import type { DoorSale } from '@/lib/utils/validate-door-sale'
import { readTicketLine, type TicketLine } from '@/lib/tables'

/** Raised by create_reservation as `code:ticket_type_id` (migration 0004). */
const REFUSALS = ['capacity_exceeded', 'ticket_type_not_found'] as const
export type ReservationRefusal = (typeof REFUSALS)[number]

export type ReservationResult =
  // items: each Tier's tickets with the Tables given (ADR-0007); null if they couldn't be read back.
  | { ok: true; reservationId: string; items: TicketLine[] | null }
  | { ok: false; error: ReservationRefusal | 'failed' }

/**
 * Creates a Reservation. With `doorSale`, it is a Door sale: created and admitted
 * at the box office in one transaction (admittedAt null = now, else the paper time).
 * 'failed' means the database couldn't answer; nothing is known to be saved.
 */
export async function createReservation(
  eventId: string,
  input: ReservationInput,
  doorSale: DoorSale | null = null,
): Promise<ReservationResult> {
  const args: Record<string, unknown> = {
    p_id: generateReservationId(),
    p_event_id: eventId,
    p_buyer_name: input.buyer_name,
    p_buyer_email: input.buyer_email,
    p_buyer_phone: input.buyer_phone,
    p_buyer_nic: input.buyer_nic,
    // The typed table number rides on every line; the database keeps it only on table Tiers (0016).
    p_items: input.table_number
      ? input.items.map(i => ({ ...i, table_number: input.table_number }))
      : input.items,
  }
  if (doorSale) args.p_admitted_at = doorSale.admittedAt

  const r = await callDb<string, ReservationRefusal>(doorSale ? 'create_door_sale' : 'create_reservation', args, REFUSALS)
  if (r.kind === 'refused') return { ok: false, error: r.code }
  if (r.kind === 'failed' || typeof r.data !== 'string') return { ok: false, error: 'failed' }
  return { ok: true, reservationId: r.data, items: await readItems(r.data) }
}

/** The new Reservation's tickets and Tables. The Reservation is saved either way, so a failed read is null, not a failure. */
async function readItems(reservationId: string): Promise<TicketLine[] | null> {
  const r = await callDb<unknown[]>('reservation_items_json', { p_reservation_id: reservationId })
  if (r.kind !== 'ok' || !Array.isArray(r.data)) return null
  return r.data.map(readTicketLine).filter((i): i is TicketLine => i !== null)
}
