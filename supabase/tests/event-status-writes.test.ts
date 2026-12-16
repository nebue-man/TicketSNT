import { describe, it, expect, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, asRole, seedEvent } from './db'

// Only Close, Archive and Restore change an event's status (see GLOSSARY.md).
describe('0012 event status writes', () => {
  let db: PGlite
  let eventId: string

  beforeEach(async () => {
    db = await createDb()
    eventId = (await seedEvent(db)).eventId
  })

  async function status() {
    const { rows } = await db.query<{ status: string }>('SELECT status FROM events WHERE id = $1', [eventId])
    return rows[0]?.status
  }

  describe('admin_update_event', () => {
    it('leaves a Closed event Closed when an edit save carries the status it read before the Close', async () => {
      await db.query(`UPDATE events SET status = 'closed' WHERE id = $1`, [eventId])
      await asRole(db, 'service_role',
        `SELECT admin_update_event($1, 'Renamed', now() + interval '2 days', 'Hall', 'Desc', NULL, 6, 'PIN123', 'published')`,
        [eventId])
      expect(await status()).toBe('closed')
      const { rows } = await db.query<{ name: string }>('SELECT name FROM events WHERE id = $1', [eventId])
      expect(rows[0].name).toBe('Renamed')
    })
  })

  describe('admin_close_event', () => {
    it('answers ok and closes a Published event', async () => {
      const [row] = await asRole<{ r: string }>(db, 'service_role', 'SELECT admin_close_event($1) AS r', [eventId])
      expect(row.r).toBe('ok')
      expect(await status()).toBe('closed')
    })

    it('anon and authenticated cannot call it', async () => {
      const sql = 'SELECT admin_close_event(gen_random_uuid())'
      await expect(asRole(db, 'anon', sql)).rejects.toThrow(/permission denied/)
      await expect(asRole(db, 'authenticated', sql)).rejects.toThrow(/permission denied/)
    })
  })
})
