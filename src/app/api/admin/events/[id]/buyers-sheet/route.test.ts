import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { unzipSync, strFromU8 } from 'fflate'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, seedEvent, items } from '../../../../../../../supabase/tests/db'

const t = vi.hoisted(() => ({ db: undefined as unknown as PGlite }))
vi.mock('@/lib/auth', () => ({ requireAuth: async () => {} }))
vi.mock('@/lib/data/db-adapter', async () => {
  const { pgliteAdapter } = await import('../../../../../../../supabase/tests/db-adapter')
  return { dbAdapter: pgliteAdapter(() => t.db) }
})

const { GET } = await import('./route')

async function download(id: string) {
  return GET(new NextRequest(`https://tickets.test/api/admin/events/${id}/buyers-sheet`), { params: Promise.resolve({ id }) })
}

describe('GET /api/admin/events/[id]/buyers-sheet', () => {
  beforeEach(async () => { t.db = await createDb() })

  it('downloads an .xlsx named after the event, with a Summary and one tab per Tier', async () => {
    const ids = await seedEvent(t.db)
    await t.db.query(
      `SELECT create_reservation('RES-AAAAAA', $1, 'Amal', 'a@x.lk', '0771234567', '200012345678', $2::jsonb)`,
      [ids.eventId, items([ids.generalId, 2])])

    const res = await download(ids.eventId)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename="Test-Show-buyers-\d{4}-\d{2}-\d{2}\.xlsx"/)
    expect(res.headers.get('cache-control')).toBe('no-store')

    const files = unzipSync(new Uint8Array(await res.arrayBuffer()))
    const workbook = strFromU8(files['xl/workbook.xml'])
    expect([...workbook.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1])).toEqual(['Summary', 'General', 'VIP'])
    const general = strFromU8(files['xl/worksheets/sheet2.xml'])
    expect(general).toContain('>RES-AAAAAA<')
    expect(general).toContain('>0771234567<')
  })

  it('still downloads for a Deleted event', async () => {
    const ids = await seedEvent(t.db)
    await t.db.query('SELECT admin_delete_event($1)', [ids.eventId])
    expect((await download(ids.eventId)).status).toBe(200)
  })

  it('answers 404 for an event that does not exist', async () => {
    expect((await download('00000000-0000-0000-0000-000000000000')).status).toBe(404)
    expect((await download('foo')).status).toBe(404)
  })

  it('answers 500, not an empty sheet, when the database cannot answer', async () => {
    const ids = await seedEvent(t.db)
    await t.db.exec('DROP FUNCTION admin_get_buyers_sheet')
    expect((await download(ids.eventId)).status).toBe(500)
  })
})
