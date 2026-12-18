import { describe, it, expect, beforeEach } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createDb, asRole, seedEvent } from './db'

// Buyers sheet (GLOSSARY.md, ADR-0010): one line per active Reservation per Tier.
describe('0018 admin_get_buyers_sheet', () => {
  let db: PGlite
  let ids: Awaited<ReturnType<typeof seedEvent>>

  beforeEach(async () => {
    db = await createDb()
    ids = await seedEvent(db)
  })

  type Line = { ticket_type_id: string; quantity: number; table_number?: string }
  async function reserve(id: string, name: string, ...lines: Line[]) {
    await asRole(db, 'service_role',
      `SELECT create_reservation($1, $2, $3, 'b@x.lk', '0771234567', '200012345678', $4::jsonb)`,
      [id, ids.eventId, name, JSON.stringify(lines)])
  }
  const vip = (quantity: number, table_number?: string): Line => ({ ticket_type_id: ids.vipId, quantity, table_number })
  const general = (quantity: number): Line => ({ ticket_type_id: ids.generalId, quantity })

  type Sheet = {
    tiers: { id: string; name: string; guests_per_table: number | null }[]
    lines: Record<string, unknown>[]
  }
  async function sheet(eventId = ids.eventId) {
    const [row] = await asRole<{ r: Sheet }>(db, 'service_role', 'SELECT admin_get_buyers_sheet($1) AS r', [eventId])
    return row.r
  }

  it('lists every Tier in Tiers-page order, even one with no bookings', async () => {
    await asRole(db, 'service_role', 'SELECT admin_set_tier_guests($1, 8)', [ids.vipId])
    expect((await sheet()).tiers).toEqual([
      { id: ids.generalId, name: 'General', guests_per_table: null },
      { id: ids.vipId, name: 'VIP', guests_per_table: 8 },
    ])
  })

  it('gives one line per Reservation per Tier, with the buyer and table number', async () => {
    await asRole(db, 'service_role', 'SELECT admin_set_tier_guests($1, 8)', [ids.vipId])
    await reserve('RES-AAAAAA', 'Amal', general(2), vip(1, 'VIP-3'))
    const { lines } = await sheet()
    expect(lines).toHaveLength(2)
    expect(lines.find(l => l.ticket_type_id === ids.vipId)).toMatchObject({
      reservation_id: 'RES-AAAAAA', buyer_name: 'Amal', buyer_phone: '0771234567', buyer_email: 'b@x.lk',
      nic: '200012345678', tier_name: 'VIP', quantity: 1, guests_per_table: 8, table_numbers: 'VIP-3',
      admitted_at: null, door_sale: false,
    })
    expect(lines.find(l => l.ticket_type_id === ids.generalId)).toMatchObject({
      quantity: 2, guests_per_table: null, table_numbers: null,
    })
  })

  it('leaves out voided Reservations', async () => {
    await reserve('RES-AAAAAA', 'Amal', general(1))
    await reserve('RES-BBBBBB', 'Bimal', general(1))
    await asRole(db, 'service_role', `SELECT admin_void_reservation('RES-BBBBBB')`)
    expect((await sheet()).lines.map(l => l.reservation_id)).toEqual(['RES-AAAAAA'])
  })

  it('gives the Admission time of a scanned Reservation', async () => {
    await reserve('RES-AAAAAA', 'Amal', general(1))
    await asRole(db, 'service_role', `SELECT scan_reservation('RES-AAAAAA', $1, 'PIN123')`, [ids.eventId])
    const [line] = (await sheet()).lines
    expect(line.admitted_at).toEqual(expect.any(String))
    expect(line.door_sale).toBe(false)
  })

  it('marks a Door sale', async () => {
    await asRole(db, 'service_role',
      `SELECT create_door_sale('RES-DOOR01', $1, 'Walk', 'w@x.lk', '077', 'NIC', $2::jsonb, now())`,
      [ids.eventId, JSON.stringify([general(3)])])
    const [line] = (await sheet()).lines
    expect(line).toMatchObject({ reservation_id: 'RES-DOOR01', quantity: 3, door_sale: true })
    expect(line.admitted_at).toEqual(expect.any(String))
  })

  it('only lists the event asked for', async () => {
    const other = await seedEvent(db)
    await reserve('RES-AAAAAA', 'Amal', general(1))
    expect((await sheet(other.eventId)).lines).toEqual([])
  })

  it('anon and authenticated cannot call it', async () => {
    const sql = 'SELECT admin_get_buyers_sheet(gen_random_uuid())'
    await expect(asRole(db, 'anon', sql)).rejects.toThrow(/permission denied/)
    await expect(asRole(db, 'authenticated', sql)).rejects.toThrow(/permission denied/)
  })
})
