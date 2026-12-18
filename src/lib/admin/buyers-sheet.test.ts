import { describe, it, expect } from 'vitest'
import { buyersSheet, buyersSheetFileName, TIER_COLUMNS, OFFLINE_NOTE, REMOVED_TIER, type BuyersSheetLine, type BuyersSheetData } from './buyers-sheet'
import type { Cell } from '@/lib/xlsx/write-xlsx'

const EVENT = { name: 'New Year Show', date_time: '2026-12-31T14:00:00Z' } // 19:30 in Colombo
const NOW = new Date('2026-12-20T04:30:00Z') // 10:00 in Colombo
const TIERS = [
  { id: 'gen', name: 'General', guests_per_table: null },
  { id: 'vip', name: 'VIP', guests_per_table: 8 },
  { id: 'kids', name: 'Kids', guests_per_table: null },
]

function line(over: Partial<BuyersSheetLine>): BuyersSheetLine {
  return {
    reservation_id: 'RES-AAAAAA', buyer_name: 'Amal', buyer_phone: '0771234567', buyer_email: 'a@x.lk',
    nic: '200012345678', booked_at: '2026-12-01T06:00:00Z', admitted_at: null, door_sale: false,
    ticket_type_id: 'gen', tier_name: 'General', quantity: 1, guests_per_table: null, table_numbers: null,
    ...over,
  }
}

const DATA: BuyersSheetData = {
  tiers: TIERS,
  lines: [
    line({ reservation_id: 'RES-CCCCCC', buyer_name: 'chathura', quantity: 2 }),
    line({ reservation_id: 'RES-AAAAAA', buyer_name: 'Amal', quantity: 2, admitted_at: '2026-12-31T14:05:00Z' }),
    line({ reservation_id: 'RES-AAAAAA', buyer_name: 'Amal', ticket_type_id: 'vip', tier_name: 'VIP', quantity: 1,
           guests_per_table: 8, table_numbers: 'VIP-3', admitted_at: '2026-12-31T14:05:00Z' }),
    line({ reservation_id: 'RES-DOOR01', buyer_name: 'Bimal', nic: null, door_sale: true, admitted_at: '2026-12-31T15:00:00Z' }),
  ],
}

const value = (c: Cell) => (c !== null && typeof c === 'object' ? c.value : c)
const values = (rows: Cell[][]) => rows.map(r => r.map(value))

describe('buyersSheet', () => {
  const sheets = buyersSheet(EVENT, DATA, NOW)

  it('has a Summary tab, then one tab per Tier in Tiers-page order, even an empty one', () => {
    expect(sheets.map(s => s.name)).toEqual(['Summary', 'General', 'VIP', 'Kids'])
  })

  it('sums each Tier on the Summary, counting a booking with several Tiers once in the total', () => {
    expect(values(sheets[0].rows)).toEqual([
      ['New Year Show'],
      ['Event date', '2026-12-31 19:30'],
      ['Downloaded', '2026-12-20 10:00'],
      [OFFLINE_NOTE],
      [],
      ['Tier', 'Bookings', 'Tickets', 'Guests', 'Admitted guests'],
      ['General', 3, 5, 5, 3],
      ['VIP', 1, 1, 8, 8],
      ['Kids', 0, 0, 0, 0],
      ['Total', 3, 6, 13, 11],
    ])
  })

  it('lists a Tier tab by buyer name A–Z, ignoring case, with every agreed column', () => {
    const general = values(sheets[1].rows)
    expect(general[0]).toEqual([...TIER_COLUMNS])
    expect(general.slice(1, -1).map(r => r[1])).toEqual(['Amal', 'Bimal', 'chathura'])
    expect(general[1]).toEqual([
      'RES-AAAAAA', 'Amal', '0771234567', 'a@x.lk', '200012345678', 2, 2, '', 'VIP × 1',
      '2026-12-31 19:35', 'No', '2026-12-01 11:30',
    ])
    expect(general[2]).toMatchObject({ 4: '', 9: '2026-12-31 20:30', 10: 'Yes' })
  })

  it('counts a Table as its Guests per Table and shows the table number', () => {
    const vip = values(sheets[2].rows)
    expect(vip[1]).toMatchObject({ 5: 1, 6: 8, 7: 'VIP-3', 8: 'General × 2' })
  })

  it('ends a Tier tab with a bold Total row, outside the filter', () => {
    const general = sheets[1]
    const total = general.rows.at(-1)!
    expect(values([total])[0]).toEqual(['Total', '3 bookings', null, null, null, 5, 5, null, null, '2 admitted', null, null])
    expect(total.every(c => c !== null && typeof c === 'object' && c.bold)).toBe(true)
    expect(general.freezeRows).toBe(1)
    expect(general.filter).toEqual({ headerRow: 1, lastRow: 4 })
  })

  it('says "1 booking", not "1 bookings"', () => {
    expect(values([sheets[2].rows.at(-1)!])[0][1]).toBe('1 booking')
  })

  it('shows "No bookings" on a Tier tab with none', () => {
    expect(values(sheets[3].rows).slice(1)).toEqual([['No bookings']])
  })

  it('puts bookings of a Tier that no longer exists on a last Removed tier tab', () => {
    const withRemoved = buyersSheet(EVENT, {
      tiers: TIERS,
      lines: [line({ ticket_type_id: null, tier_name: null, quantity: 4 })],
    }, NOW)
    expect(withRemoved.map(s => s.name)).toEqual(['Summary', 'General', 'VIP', 'Kids', REMOVED_TIER])
    expect(values(withRemoved[4].rows)[1]).toMatchObject({ 0: 'RES-AAAAAA', 5: 4 })
  })

  it('gives Tier tabs valid, unique Excel names, never clashing with Summary', () => {
    const odd = buyersSheet(EVENT, {
      tiers: [{ id: 'a', name: 'Summary', guests_per_table: null }, { id: 'b', name: 'VIP: Front/Left', guests_per_table: null }],
      lines: [],
    }, NOW)
    expect(odd.map(s => s.name)).toEqual(['Summary', 'Summary (2)', 'VIP- Front-Left'])
  })
})

describe('buyersSheetFileName', () => {
  it('names the file after the event and its date in Sri Lanka time', () => {
    expect(buyersSheetFileName(EVENT)).toBe('New-Year-Show-buyers-2026-12-31.xlsx')
    expect(buyersSheetFileName({ name: 'Late Show', date_time: '2026-12-31T20:00:00Z' })).toBe('Late-Show-buyers-2027-01-01.xlsx')
  })

  it('keeps letters of any language and falls back to "event"', () => {
    expect(buyersSheetFileName({ name: 'සිංහල Night!', date_time: '2026-12-31T14:00:00Z' }))
      .toBe('සිංහල-Night-buyers-2026-12-31.xlsx')
    expect(buyersSheetFileName({ name: '***', date_time: '2026-12-31T14:00:00Z' })).toBe('event-buyers-2026-12-31.xlsx')
  })
})
