import { describe, it, expect, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, asRole, seedEvent, items } from './db'

// Tables (GLOSSARY.md, ADR-0007): one ticket of a table Tier is one whole Table,
// given automatically, first free in the order the admin listed them.
describe('0014 Tables', () => {
  let db: PGlite
  let ids: Awaited<ReturnType<typeof seedEvent>>

  beforeEach(async () => {
    db = await createDb()
    ids = await seedEvent(db)
  })

  async function setTables(labels: string[] | null, guests: number | null = 8, tierId = ids.vipId) {
    const [row] = await asRole<{ r: string }>(db, 'service_role',
      'SELECT admin_set_tier_tables($1, $2::jsonb, $3) AS r', [tierId, labels && JSON.stringify(labels), guests])
    return row.r
  }
  async function reserve(id: string, ...pairs: [string, number][]) {
    await asRole(db, 'service_role',
      `SELECT create_reservation($1, $2, 'Buyer', 'b@x.lk', '077', 'NIC', $3::jsonb)`,
      [id, ids.eventId, items(...pairs)])
  }
  async function tablesOf(id: string) {
    const [row] = await asRole<{ r: { tables: string[] }[] }>(db, 'service_role',
      'SELECT reservation_items_json($1) AS r', [id])
    return row.r.flatMap(i => i.tables)
  }

  it('gives each Table ticket the first free Table, in the order the admin listed them', async () => {
    expect(await setTables(['B2', 'A1', 'C3'])).toBe('ok')
    await reserve('RES-AAAAAA', [ids.vipId, 2])
    await reserve('RES-BBBBBB', [ids.vipId, 1])
    expect(await tablesOf('RES-AAAAAA')).toEqual(['B2', 'A1'])
    expect(await tablesOf('RES-BBBBBB')).toEqual(['C3'])
  })

  it('makes the Tier sold out when every Table is taken', async () => {
    await setTables(['A1', 'A2'])
    await reserve('RES-AAAAAA', [ids.vipId, 2])
    await expect(reserve('RES-BBBBBB', [ids.vipId, 1])).rejects.toThrow(/capacity_exceeded/)
    // Standing tickets in the same event still sell, and never get a Table.
    await reserve('RES-CCCCCC', [ids.generalId, 3])
    expect(await tablesOf('RES-CCCCCC')).toEqual([])
  })

  it('frees a voided Reservation\'s Tables for the next buyer, and keeps a record of them', async () => {
    await setTables(['A1', 'A2'])
    await reserve('RES-AAAAAA', [ids.vipId, 2])
    await asRole(db, 'service_role', `SELECT admin_void_reservation('RES-AAAAAA')`)
    await reserve('RES-BBBBBB', [ids.vipId, 1])
    expect(await tablesOf('RES-BBBBBB')).toEqual(['A1'])
    expect(await tablesOf('RES-AAAAAA')).toEqual(['A1', 'A2'])
  })

  describe('where Tables are shown', () => {
    const VIP_ITEM = { ticket_type_name: 'VIP', quantity: 2, tables: ['A1', 'A2'], guests_per_table: 8 }
    const GENERAL_ITEM = { ticket_type_name: 'General', quantity: 3, tables: [], guests_per_table: null }

    beforeEach(async () => {
      await setTables(['A1', 'A2', 'A3'])
      await reserve('RES-AAAAAA', [ids.generalId, 3], [ids.vipId, 2])
    })

    async function fn<T>(sql: string, params: unknown[] = []) {
      const [row] = await asRole<{ r: T }>(db, 'service_role', `SELECT ${sql} AS r`, params)
      return row.r
    }

    it('gives the gate Scan each Tier\'s Tables and Guests per Table, also on a Re-scan', async () => {
      const scan = () => fn<{ code: string; items: unknown[] }>(`scan_reservation('RES-AAAAAA', $1, 'PIN123')`, [ids.eventId])
      expect(await scan()).toMatchObject({ code: 'admitted', items: [GENERAL_ITEM, VIP_ITEM] })
      expect(await scan()).toMatchObject({ code: 'already_scanned', items: [GENERAL_ITEM, VIP_ITEM] })
    })

    it('puts the Tables in the Gate list', async () => {
      const list = await fn<{ reservations: { items: unknown[] }[] }>(`gate_get_list($1, 'PIN123')`, [ids.eventId])
      expect(list.reservations[0].items).toEqual([GENERAL_ITEM, VIP_ITEM])
    })

    it('shows the Buyers list each Reservation\'s Tables, and a voided one the Tables it had', async () => {
      await asRole(db, 'service_role', `SELECT admin_void_reservation('RES-AAAAAA')`)
      const list = await fn<{ items: unknown[] }[]>('admin_get_reservations($1)', [ids.eventId])
      expect(list[0].items).toEqual([GENERAL_ITEM, VIP_ITEM])
    })

    it('counts a Table as its Guests per Table in the Offline scan issues', async () => {
      await fn(`scan_reservation('RES-AAAAAA', $1, 'PIN123')`, [ids.eventId])
      await fn(`gate_upload_offline_scans($1, 'PIN123', 'Gate 2', $2::jsonb)`,
        [ids.eventId, JSON.stringify([{ reservation_id: 'RES-AAAAAA', scanned_at: new Date().toISOString() }])])
      const issues = await asRole<{ tickets: number }>(db, 'service_role', 'SELECT tickets FROM admin_get_offline_scan_issues($1)', [ids.eventId])
      expect(issues).toEqual([{ tickets: 3 + 2 * 8 }])
    })

    it('counts an admitted Table as its Guests per Table in the Door count', async () => {
      await fn(`scan_reservation('RES-AAAAAA', $1, 'PIN123')`, [ids.eventId])
      expect(await fn('admin_get_door_count($1)', [ids.eventId])).toMatchObject({
        tickets_sold: 3 + 2 * 8, tickets_admitted: 3 + 2 * 8, reservations_admitted: 1,
      })
    })
  })

  describe('the admin\'s list of Tables', () => {
    async function tier() {
      const [row] = await asRole<{ capacity: number; guests_per_table: number | null }>(db, 'service_role',
        'SELECT capacity, guests_per_table FROM admin_get_tier($1)', [ids.vipId])
      return row
    }

    it('makes the Tier\'s capacity the number of Tables, stored in capitals', async () => {
      expect(await setTables([' a1 ', 'vip-2', 'B 3'], 10)).toBe('ok')
      expect(await tier()).toEqual({ capacity: 3, guests_per_table: 10 })
      await reserve('RES-AAAAAA', [ids.vipId, 2])
      expect(await tablesOf('RES-AAAAAA')).toEqual(['A1', 'VIP-2'])
    })

    it('refuses a bad label, a repeated one, or one another Tier of the event already has', async () => {
      expect(await setTables(['A1', 'A#2'])).toBe('invalid:A#2')
      expect(await setTables(['TOOLONGLABEL1'])).toBe('invalid:TOOLONGLABEL1')
      expect(await setTables(['A1', 'a1'])).toBe('duplicate:A1')
      expect(await setTables(['P1', 'P2'], 8, ids.generalId)).toBe('ok')
      expect(await setTables(['A1', 'p2'])).toBe('other_tier:P2')
      expect(await setTables(['A1'], 0)).toBe('invalid_guests')
    })

    it('lets another event reuse the same labels', async () => {
      const other = await seedEvent(db)
      expect(await setTables(['A1'])).toBe('ok')
      expect(await setTables(['A1'], 8, other.vipId)).toBe('ok')
    })

    it('keeps a taken Table: it can\'t be removed or renamed, while free ones can', async () => {
      await setTables(['A1', 'A2', 'A3'])
      await reserve('RES-AAAAAA', [ids.vipId, 1])
      expect(await setTables(['A2', 'A3'])).toBe('taken:A1')
      expect(await setTables(['A9', 'A1'])).toBe('ok')
      expect(await tier()).toEqual({ capacity: 2, guests_per_table: 8 })
      await reserve('RES-BBBBBB', [ids.vipId, 1])
      expect(await tablesOf('RES-BBBBBB')).toEqual(['A9'])
    })

    it('turns Tables off only while none is taken', async () => {
      await setTables(['A1', 'A2'])
      await reserve('RES-AAAAAA', [ids.vipId, 1])
      expect(await setTables(null)).toBe('taken:A1')
      await asRole(db, 'service_role', `SELECT admin_void_reservation('RES-AAAAAA')`)
      expect(await setTables([])).toBe('ok')
      expect((await tier()).guests_per_table).toBeNull()
    })

    it('refuses to give Tables to a Tier that has already sold standing tickets', async () => {
      await reserve('RES-AAAAAA', [ids.vipId, 1])
      expect(await setTables(['A1'])).toBe('has_bookings')
    })

    it('keeps the capacity at the number of Tables when the Tier\'s name, price or capacity is edited', async () => {
      await setTables(['A1', 'A2'])
      const [row] = await asRole<{ r: string }>(db, 'service_role',
        `SELECT admin_update_tier($1, 'VIP Table', 150000, 50) AS r`, [ids.vipId])
      expect(row.r).toBe('ok')
      expect(await tier()).toEqual({ capacity: 2, guests_per_table: 8 })
    })

    it('shows the admin every Table of the event, in order, with the Reservation holding it', async () => {
      await setTables(['A2', 'A1'])
      await setTables(['P1'], 10, ids.generalId)
      await reserve('RES-AAAAAA', [ids.vipId, 1])
      const [row] = await asRole<{ r: unknown }>(db, 'service_role', 'SELECT admin_get_tier_tables($1) AS r', [ids.eventId])
      expect(row.r).toEqual([
        { ticket_type_id: ids.generalId, label: 'P1', reservation_id: null },
        { ticket_type_id: ids.vipId, label: 'A2', reservation_id: 'RES-AAAAAA' },
        { ticket_type_id: ids.vipId, label: 'A1', reservation_id: null },
      ])
    })

    it('refuses to delete a table Tier whose Reservations were all voided, since they keep its record', async () => {
      await setTables(['A1'])
      await reserve('RES-AAAAAA', [ids.vipId, 1])
      await asRole(db, 'service_role', `SELECT admin_void_reservation('RES-AAAAAA')`)
      const [row] = await asRole<{ r: string }>(db, 'service_role', 'SELECT admin_delete_tier($1) AS r', [ids.vipId])
      expect(row.r).toBe('has_bookings')
    })

    it('answers not_found for a Tier that does not exist', async () => {
      expect(await setTables(['A1'], 8, '00000000-0000-0000-0000-000000000000')).toBe('not_found')
    })
  })
})
