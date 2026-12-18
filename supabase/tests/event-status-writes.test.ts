import { describe, it, expect, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, asRole, seedEvent } from './db'

// Only Delete and Restore change an event's status (see GLOSSARY.md).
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
})
