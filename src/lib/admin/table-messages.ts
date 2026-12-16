import type { SetTablesRefusal } from '@/lib/data/admin/tiers'

/** Why a Tier's Tables couldn't be set, in the admin's words. */
export function tablesRefusalMessage(r: SetTablesRefusal): string {
  switch (r.reason) {
    case 'not_found':      return 'Tier not found'
    case 'invalid_guests': return 'Guests per table must be at least 1'
    case 'has_bookings':   return 'This tier has already sold tickets without tables, so it can’t be given tables'
    case 'invalid':        return `"${r.label}" isn’t a Table label: use up to 10 letters, digits, spaces or hyphens`
    case 'duplicate':      return `${r.label} is listed twice`
    case 'other_tier':     return `${r.label} is already a Table of another tier`
    case 'taken':          return `${r.label} is taken by a reservation, so it can’t be removed or renamed`
  }
}

/** Reads { tables: string[] | null, guestsPerTable } from a request body. undefined = not given. */
export function readTablesBody(body: Record<string, unknown>):
  | { given: false }
  | { given: true; labels: string[] | null; guestsPerTable: number | null }
  | { given: true; error: string } {
  if (!('tables' in body)) return { given: false }
  if (body.tables === null) return { given: true, labels: null, guestsPerTable: null }
  if (!Array.isArray(body.tables) || !body.tables.every(t => typeof t === 'string') || body.tables.length === 0) {
    return { given: true, error: 'List at least one Table' }
  }
  const guests = body.guestsPerTable
  if (typeof guests !== 'number' || !Number.isInteger(guests) || guests < 1) {
    return { given: true, error: 'Guests per table must be at least 1' }
  }
  return { given: true, labels: body.tables as string[], guestsPerTable: guests }
}
