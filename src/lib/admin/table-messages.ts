import type { SetGuestsRefusal } from '@/lib/data/admin/tiers'

/** Why a Tier couldn't be switched to or from coming with a table, in the admin's words. */
export function guestsRefusalMessage(r: SetGuestsRefusal): string {
  switch (r.reason) {
    case 'not_found':      return 'Tier not found'
    case 'invalid_guests': return 'Guests per table must be at least 1'
    case 'has_bookings':   return 'This tier already has bookings, so it can’t be switched to or from tables'
  }
}

/** Reads { guestsPerTable: number | null } from a request body: null = standing Tier. undefined = not given. */
export function readGuestsBody(body: Record<string, unknown>):
  | { given: false }
  | { given: true; guestsPerTable: number | null }
  | { given: true; error: string } {
  if (!('guestsPerTable' in body)) return { given: false }
  const guests = body.guestsPerTable
  if (guests === null) return { given: true, guestsPerTable: null }
  if (typeof guests !== 'number' || !Number.isInteger(guests) || guests < 1) {
    return { given: true, error: 'Guests per table must be at least 1' }
  }
  return { given: true, guestsPerTable: guests }
}
