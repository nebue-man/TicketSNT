import { describe, it, expect } from 'vitest'
import { readTableNumber, tableLines, guestsIn } from './tables'

describe('readTableNumber: the table number staff type on the booking', () => {
  it('keeps letters, digits and symbols as typed, trimmed, with inner spaces as one', () => {
    expect(readTableNumber('  vip-3 /  Left #2 ')).toEqual({ ok: true, value: 'vip-3 / Left #2' })
    expect(readTableNumber('12')).toEqual({ ok: true, value: '12' })
  })

  it('treats blank or absent as no table number', () => {
    expect(readTableNumber(undefined)).toEqual({ ok: true, value: null })
    expect(readTableNumber(null)).toEqual({ ok: true, value: null })
    expect(readTableNumber('   ')).toEqual({ ok: true, value: null })
  })

  it('refuses anything but text, and more than 40 characters', () => {
    expect(readTableNumber(12)).toEqual({ ok: false, error: 'Table number must be text' })
    expect(readTableNumber('x'.repeat(40))).toEqual({ ok: true, value: 'x'.repeat(40) })
    expect(readTableNumber('x'.repeat(41))).toEqual({ ok: false, error: 'Table number can be at most 40 characters' })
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

  it('says Tables, with guests each, when one typed number covers several Tables', () => {
    expect(tableLines([{ ticket_type_name: 'VIP', quantity: 2, tables: ['A1 & A2'], guests_per_table: 8 }]))
      .toEqual(['Tables A1 & A2 · up to 8 guests each'])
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
