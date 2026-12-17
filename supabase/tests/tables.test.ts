import { describe, it, expect, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, asRole, seedEvent } from './db'

// Tables (GLOSSARY.md, ADR-0008): one ticket of a table Tier is one whole Table.
// Staff type its table number on the booking; nothing is given out automatically.
describe('0016 typed table numbers', () => {
  let db: PGlite
  let ids: Awaited<ReturnType<typeof seedEvent>>

  beforeEach(async () => {
    db = await createDb()
    ids = await seedEvent(db)
  })

  async function setGuests(guests: number | null, tierId = ids.vipId) {
    const [row] = await asRole<{ r: string }>(db, 'service_role',
      'SELECT admin_set_tier_guests($1, $2) AS r', [tierId, guests])
    return row.r
  }
  type Line = { ticket_type_id: string; quantity: number; table_number?: string }
  async function reserve(id: string, ...lines: Line[]) {
    await asRole(db, 'service_role',
      `SELECT create_reservation($1, $2, 'Buyer', 'b@x.lk', '077', 'NIC', $3::jsonb)`,
      [id, ids.eventId, JSON.stringify(lines)])
  }
  const vip = (quantity: number, table_number?: string): Line => ({ ticket_type_id: ids.vipId, quantity, table_number })
  const general = (quantity: number, table_number?: string): Line => ({ ticket_type_id: ids.generalId, quantity, table_number })
  async function tablesOf(id: string) {
    const [row] = await asRole<{ r: { tables: string[] }[] }>(db, 'service_role',
      'SELECT reservation_items_json($1) AS r', [id])
    return row.r.flatMap(i => i.tables)
  }
  async function tier(tierId = ids.vipId) {
    const [row] = await asRole<{ capacity: number; sold: number; guests_per_table: number | null }>(db, 'service_role',
      'SELECT capacity, sold, guests_per_table FROM admin_get_tier($1)', [tierId])
    return row
  }

  it('keeps the table number staff typed, as given apart from spaces at the ends', async () => {
    await setGuests(8)
    await reserve('RES-AAAAAA', vip(1, '  vip-3 / Left #2 '))
    expect(await tablesOf('RES-AAAAAA')).toEqual(['vip-3 / Left #2'])
  })

  it('lets staff leave the table number blank', async () => {
    await setGuests(8)
    await reserve('RES-AAAAAA', vip(1))
    await reserve('RES-BBBBBB', vip(1, '   '))
    expect(await tablesOf('RES-AAAAAA')).toEqual([])
    expect(await tablesOf('RES-BBBBBB')).toEqual([])
  })

  it('keeps a table number only on a table Tier\'s tickets', async () => {
    await setGuests(8)
    await reserve('RES-AAAAAA', general(2, 'A1'), vip(1, 'A1'))
    const [row] = await asRole<{ r: unknown }>(db, 'service_role', 'SELECT reservation_items_json($1) AS r', ['RES-AAAAAA'])
    expect(row.r).toEqual([
      { ticket_type_name: 'General', quantity: 2, tables: [], guests_per_table: null },
      { ticket_type_name: 'VIP', quantity: 1, tables: ['A1'], guests_per_table: 8 },
    ])
  })

  it('refuses a table number longer than 40 characters', async () => {
    await setGuests(8)
    await expect(reserve('RES-AAAAAA', vip(1, 'x'.repeat(41)))).rejects.toThrow(/table_number/)
  })

  it('sells a table Tier up to the capacity the admin set, and gives voided Table tickets back', async () => {
    await setGuests(8)
    const [row] = await asRole<{ r: string }>(db, 'service_role', `SELECT admin_update_tier($1, 'VIP', 15000, 2) AS r`, [ids.vipId])
    expect(row.r).toBe('ok')
    await reserve('RES-AAAAAA', vip(2, 'A1, A2'))
    await expect(reserve('RES-BBBBBB', vip(1, 'A3'))).rejects.toThrow(/capacity_exceeded/)
    await asRole(db, 'service_role', `SELECT admin_void_reservation('RES-AAAAAA')`)
    expect(await tier()).toMatchObject({ capacity: 2, sold: 0 })
    await reserve('RES-BBBBBB', vip(1, 'A1'))
    // The voided Reservation still shows the table number it had.
    expect(await tablesOf('RES-AAAAAA')).toEqual(['A1, A2'])
  })

  describe('where the table number is shown', () => {
    const VIP_ITEM = { ticket_type_name: 'VIP', quantity: 1, tables: ['T-12'], guests_per_table: 8 }
    const GENERAL_ITEM = { ticket_type_name: 'General', quantity: 3, tables: [], guests_per_table: null }

    beforeEach(async () => {
      await setGuests(8)
      await reserve('RES-AAAAAA', general(3), vip(1, 'T-12'))
    })

    async function fn<T>(sql: string, params: unknown[] = []) {
      const [row] = await asRole<{ r: T }>(db, 'service_role', `SELECT ${sql} AS r`, params)
      return row.r
    }

    it('gives the gate Scan the table number, also on a Re-scan', async () => {
      const scan = () => fn<{ code: string; items: unknown[] }>(`scan_reservation('RES-AAAAAA', $1, 'PIN123')`, [ids.eventId])
      expect(await scan()).toMatchObject({ code: 'admitted', items: [GENERAL_ITEM, VIP_ITEM] })
      expect(await scan()).toMatchObject({ code: 'already_scanned', items: [GENERAL_ITEM, VIP_ITEM] })
    })

    it('puts the table number in the Gate list', async () => {
      const list = await fn<{ reservations: { items: unknown[] }[] }>(`gate_get_list($1, 'PIN123')`, [ids.eventId])
      expect(list.reservations[0].items).toEqual([GENERAL_ITEM, VIP_ITEM])
    })

    it('shows the Buyers list the table number, also once voided', async () => {
      await asRole(db, 'service_role', `SELECT admin_void_reservation('RES-AAAAAA')`)
      const list = await fn<{ items: unknown[] }[]>('admin_get_reservations($1)', [ids.eventId])
      expect(list[0].items).toEqual([GENERAL_ITEM, VIP_ITEM])
    })

    it('keeps the table number on a Door sale', async () => {
      await fn(`create_door_sale('RES-BBBBBB', $1, 'Door', 'd@x.lk', '077', 'NIC', $2::jsonb, NULL)`,
        [ids.eventId, JSON.stringify([vip(1, 'B7')])])
      expect(await tablesOf('RES-BBBBBB')).toEqual(['B7'])
    })

    it('counts an admitted Table as its Guests per Table in the Door count', async () => {
      await fn(`scan_reservation('RES-AAAAAA', $1, 'PIN123')`, [ids.eventId])
      expect(await fn('admin_get_door_count($1)', [ids.eventId])).toMatchObject({
        tickets_sold: 3 + 8, tickets_admitted: 3 + 8, reservations_admitted: 1,
      })
    })
  })

  describe('the admin marks a Tier as coming with a table', () => {
    it('sets and clears Guests per Table, leaving the capacity alone', async () => {
      expect(await setGuests(10)).toBe('ok')
      expect(await tier()).toMatchObject({ capacity: 100, guests_per_table: 10 })
      expect(await setGuests(null)).toBe('ok')
      expect((await tier()).guests_per_table).toBeNull()
    })

    it('refuses fewer than 1 guest, and a Tier that does not exist', async () => {
      expect(await setGuests(0)).toBe('invalid_guests')
      expect(await setGuests(8, '00000000-0000-0000-0000-000000000000')).toBe('not_found')
    })

    it('won\'t switch tables on or off once the Tier has sold tickets, but can change the guests', async () => {
      await reserve('RES-AAAAAA', general(1))
      expect(await setGuests(8, ids.generalId)).toBe('has_bookings')
      await setGuests(8)
      await reserve('RES-BBBBBB', vip(1, 'A1'))
      expect(await setGuests(null)).toBe('has_bookings')
      expect(await setGuests(10)).toBe('ok')
    })

    it('refuses to delete a table Tier whose Reservations were all voided, since they keep its record', async () => {
      await setGuests(8)
      await reserve('RES-AAAAAA', vip(1, 'A1'))
      await asRole(db, 'service_role', `SELECT admin_void_reservation('RES-AAAAAA')`)
      const [row] = await asRole<{ r: string }>(db, 'service_role', 'SELECT admin_delete_tier($1) AS r', [ids.vipId])
      expect(row.r).toBe('has_bookings')
    })
  })
})
