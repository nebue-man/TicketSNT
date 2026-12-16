import { describe, it, expect, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, asRole, seedEvent, items } from './db'

describe('0013 admin_get_reservations', () => {
  let db: PGlite
  let eventId: string

  beforeEach(async () => {
    db = await createDb()
    const ids = await seedEvent(db)
    eventId = ids.eventId
    await db.query(
      `SELECT create_reservation('RES-AAAAAA', $1, 'Nimal', 'n@example.com', '0771234567', '200012345678', $2::jsonb)`,
      [eventId, items([ids.generalId, 2])])
  })

  it('works for service_role even with no table privileges, as on the live database', async () => {
    await db.exec('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM service_role')
    await expect(asRole(db, 'service_role', 'SELECT 1 FROM reservations')).rejects.toThrow(/permission denied/)
    const [row] = await asRole<{ r: { id: string; admitted: boolean }[] }>(
      db, 'service_role', 'SELECT admin_get_reservations($1) AS r', [eventId])
    expect(row.r.map(x => [x.id, x.admitted])).toEqual([['RES-AAAAAA', false]])
  })

  it('answers an empty list for an event with no Reservations', async () => {
    const [row] = await asRole<{ r: unknown[] }>(db, 'service_role', 'SELECT admin_get_reservations(gen_random_uuid()) AS r')
    expect(row.r).toEqual([])
  })

  it('anon and authenticated cannot call it', async () => {
    const sql = 'SELECT admin_get_reservations(gen_random_uuid())'
    await expect(asRole(db, 'anon', sql)).rejects.toThrow(/permission denied/)
    await expect(asRole(db, 'authenticated', sql)).rejects.toThrow(/permission denied/)
  })
})
