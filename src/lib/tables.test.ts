import { describe, it, expect } from 'vitest'
import { parseTableList, tableLines, guestsIn } from './tables'

describe('parseTableList: the admin\'s list of Tables', () => {
  it('reads labels separated by commas or new lines, in capitals and in order', () => {
    expect(parseTableList('b2, a1\nVip-3 ,, ')).toEqual({ ok: true, labels: ['B2', 'A1', 'VIP-3'] })
  })

  it('expands a range of numbered Tables', () => {
    expect(parseTableList('A1-A4, B10–B11')).toEqual({ ok: true, labels: ['A1', 'A2', 'A3', 'A4', 'B10', 'B11'] })
    expect(parseTableList('1-3')).toEqual({ ok: true, labels: ['1', '2', '3'] })
  })

  it('refuses a bad label, a repeated one, a backwards range and an empty list', () => {
    expect(parseTableList('A1, A#2')).toEqual({ ok: false, error: '"A#2" isn\'t a Table label: use up to 10 letters, digits, spaces or hyphens' })
    expect(parseTableList('A1-A3, a2')).toEqual({ ok: false, error: 'A2 is listed twice' })
    expect(parseTableList('A5-A1')).toEqual({ ok: false, error: '"A5-A1" counts backwards' })
    expect(parseTableList(' , ')).toEqual({ ok: false, error: 'List at least one Table' })
  })

  it('refuses more than 200 Tables', () => {
    expect(parseTableList('T1-T201')).toEqual({ ok: false, error: 'At most 200 Tables per tier' })
  })
})

describe('tableLines: how gate staff and buyers see a Reservation\'s Tables', () => {
  const standing = { ticket_type_name: 'General', quantity: 3, tables: [], guests_per_table: null }

  it('shows one Table with its guests', () => {
    expect(tableLines([standing, { ticket_type_name: 'VIP', quantity: 1, tables: ['A1'], guests_per_table: 8 }]))
      .toEqual(['Table A1 · up to 8 guests'])
  })

  it('shows several Tables of a Tier on one line, and each table Tier on its own', () => {
    expect(tableLines([
      { ticket_type_name: 'VIP', quantity: 2, tables: ['A1', 'A4'], guests_per_table: 8 },
      { ticket_type_name: 'Platinum', quantity: 1, tables: ['P2'], guests_per_table: 10 },
    ])).toEqual(['Tables A1, A4 · up to 8 guests each', 'Table P2 · up to 10 guests'])
  })

  it('shows nothing for standing tickets only, or a list from before Tables existed', () => {
    expect(tableLines([standing, { ticket_type_name: 'General', quantity: 1 }])).toEqual([])
  })
})

describe('guestsIn: how many people a Tier\'s tickets admit', () => {
  it('counts a standing ticket as 1 and a Table as its Guests per Table', () => {
    expect(guestsIn({ quantity: 3, guests_per_table: null })).toBe(3)
    expect(guestsIn({ quantity: 2, guests_per_table: 8 })).toBe(16)
    expect(guestsIn({ quantity: 2 })).toBe(2)
  })
})
