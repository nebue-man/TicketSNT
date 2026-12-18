import { describe, it, expect, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, asRole, seedEvent, items } from './db'

const PERMISSION_DENIED = /permission denied/

// Delete hides an event and never erases it; Restore brings it back exactly as
// it was (ADR-0009). The status value of a Deleted event is 'archived'.
describe('0017 delete and restore events', () => {
  let db: PGlite
  let ids: Awaited<ReturnType<typeof seedEvent>>

  beforeEach(async () => {
    db = await createDb()
    ids = await seedEvent(db)
  })

  async function call(fn: string, id = ids.eventId) {
    const [row] = await asRole<{ r: string }>(db, 'service_role', `SELECT ${fn}($1) AS r`, [id])
    return row.r
  }
  async function status(id = ids.eventId) {
    const { rows } = await db.query<{ status: string }>('SELECT status FROM events WHERE id = $1', [id])
    return rows[0]?.status
  }
  async function setStatus(s: string) {
    await db.query(`UPDATE events SET status = $2::event_status WHERE id = $1`, [ids.eventId, s])
  }
  async function reserve() {
    await asRole(db, 'service_role',
      `SELECT create_reservation('RES-AAAAAA', $1, 'Buyer', 'b@x.lk', '077', 'NIC', $2::jsonb)`,
      [ids.eventId, items([ids.generalId, 1])])
  }
  async function count(table: string) {
    const { rows } = await db.query(`SELECT 1 FROM ${table} WHERE event_id = $1`, [ids.eventId])
    return rows.length
  }

  describe('admin_delete_event', () => {
    it('hides an event with no reservations and keeps it and its ticket tiers', async () => {
      expect(await call('admin_delete_event')).toBe('ok')
      expect(await status()).toBe('archived')
      expect(await count('ticket_types')).toBe(2)
    })

    it('hides an event with reservations and keeps them', async () => {
      await reserve()
      expect(await call('admin_delete_event')).toBe('ok')
      expect(await status()).toBe('archived')
      expect(await count('reservations')).toBe(1)
    })

    it('can delete a Closed event', async () => {
      await setStatus('closed')
      expect(await call('admin_delete_event')).toBe('ok')
      expect(await status()).toBe('archived')
    })

    it('reports an unknown event', async () => {
      expect(await call('admin_delete_event', '00000000-0000-0000-0000-000000000000')).toBe('not_found')
    })
  })

  describe('admin_restore_event', () => {
    it('brings a Published event back Published', async () => {
      await call('admin_delete_event')
      expect(await call('admin_restore_event')).toBe('ok')
      expect(await status()).toBe('published')
    })

    it('brings a Closed event back Closed', async () => {
      await setStatus('closed')
      await call('admin_delete_event')
      expect(await call('admin_restore_event')).toBe('ok')
      expect(await status()).toBe('closed')
    })

    it('deleting twice still restores the status from before the first delete', async () => {
      await call('admin_delete_event')
      await call('admin_delete_event')
      await call('admin_restore_event')
      expect(await status()).toBe('published')
    })

    it('forgets the old status once restored, so a later delete remembers the new one', async () => {
      await call('admin_delete_event')
      await call('admin_restore_event')
      await setStatus('closed')
      await call('admin_delete_event')
      await call('admin_restore_event')
      expect(await status()).toBe('closed')
    })

    it('brings an event archived before 0017 back Closed, as before', async () => {
      await setStatus('archived')
      expect(await call('admin_restore_event')).toBe('ok')
      expect(await status()).toBe('closed')
    })

    it('leaves an event that is not deleted alone', async () => {
      expect(await call('admin_restore_event')).toBe('not_deleted')
      expect(await status()).toBe('published')
    })

    it('reports an unknown event', async () => {
      expect(await call('admin_restore_event', '00000000-0000-0000-0000-000000000000')).toBe('not_found')
    })
  })

  it.each(['admin_close_event', 'admin_archive_event'])('%s no longer exists', async fn => {
    await expect(call(fn)).rejects.toThrow(/does not exist/)
  })

  it.each(['admin_delete_event', 'admin_restore_event'])(
    'anon and authenticated cannot call %s',
    async fn => {
      const sql = `SELECT ${fn}(gen_random_uuid())`
      await expect(asRole(db, 'anon', sql)).rejects.toThrow(PERMISSION_DENIED)
      await expect(asRole(db, 'authenticated', sql)).rejects.toThrow(PERMISSION_DENIED)
    },
  )
})
