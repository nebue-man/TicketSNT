import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, seedEvent, items } from '../../../../supabase/tests/db'

const t = vi.hoisted(() => ({ db: undefined as unknown as PGlite }))
vi.mock('@/lib/data/db-adapter', async () => {
  const { pgliteAdapter } = await import('../../../../supabase/tests/db-adapter')
  return { dbAdapter: pgliteAdapter(() => t.db) }
})

const { getReservationsForEvent } = await import('./reservations')
const { DbFailure } = await import('../db')

async function reserve(code: string, eventId: string, ticketTypeId: string, quantity: number, name: string) {
  await t.db.query(
    `SELECT create_reservation($1, $2, $3, 'b@example.com', '0771234567', '200012345678', $4::jsonb)`,
    [code, eventId, name, items([ticketTypeId, quantity])],
  )
}

describe('getReservationsForEvent', () => {
  let ids: Awaited<ReturnType<typeof seedEvent>>

  beforeEach(async () => {
    t.db = await createDb()
    ids = await seedEvent(t.db)
    await reserve('RES-AAAAAA', ids.eventId, ids.generalId, 2, 'Nimal')
    await t.db.query(`UPDATE reservations SET created_at = now() - interval '1 hour' WHERE id = 'RES-AAAAAA'`)
    await reserve('RES-BBBBBB', ids.eventId, ids.vipId, 1, 'Amal')
    await t.db.query(`SELECT scan_reservation('RES-BBBBBB', $1, 'PIN123')`, [ids.eventId])
  })

  it('returns every Reservation for the event, newest first, marked admitted or not', async () => {
    const rows = await getReservationsForEvent(ids.eventId)
    expect(rows.map(r => [r.id, r.buyer_name, r.admitted])).toEqual([
      ['RES-BBBBBB', 'Amal', true],
      ['RES-AAAAAA', 'Nimal', false],
    ])
  })

  it('lists the tickets of each Reservation', async () => {
    const rows = await getReservationsForEvent(ids.eventId)
    expect(rows.map(r => r.items)).toEqual([
      [{ ticket_type_name: 'VIP', quantity: 1, tables: [], guests_per_table: null }],
      [{ ticket_type_name: 'General', quantity: 2, tables: [], guests_per_table: null }],
    ])
  })

  it('returns no Reservations for an ID that is not a UUID, without asking the database', async () => {
    expect(await getReservationsForEvent('foo')).toEqual([])
  })

  it('throws a DbFailure when the database cannot answer, never an empty list', async () => {
    await t.db.exec('DROP FUNCTION IF EXISTS admin_get_reservations')
    await expect(getReservationsForEvent(ids.eventId)).rejects.toBeInstanceOf(DbFailure)
  })
})
