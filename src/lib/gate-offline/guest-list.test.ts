import { describe, it, expect } from 'vitest'
import { guestList } from './guest-list'
import type { GateList, GateListEntry } from './gate-list'

const entry = (buyerName: string, tickets: [string, number][], more: Partial<GateListEntry> = {}): GateListEntry => ({
  buyerName,
  items: tickets.map(([ticket_type_name, quantity]) => ({ ticket_type_name, quantity })),
  void: false,
  admittedAt: null,
  ...more,
})

const LIST: GateList = {
  eventId: 'e1',
  doorsAt: '2027-01-30T13:30:00Z',
  generatedAt: '2027-01-30T13:00:00Z',
  reservations: {
    'RES-AAAAAA': entry('Nimal Perera', [['General', 2]]),
    'RES-BBBBBB': entry('amal Silva', [['General', 1], ['VIP', 1]], { admittedAt: '2027-01-30T13:40:00Z' }),
    'RES-CCCCCC': entry('Kasun Fernando', [['VIP', 3]]),
    'RES-DDDDDD': entry('Ruwan Jayasuriya', [['General', 4]], { void: true }),
    'RES-EEEEEE': entry('Dilani Wickrama', [['General', 1]], { admittedAt: '2027-01-30T13:35:00Z' }),
  },
}

const ids = (rows: { reservationId: string }[]) => rows.map(r => r.reservationId)

describe('guestList', () => {
  it('splits Reservations into not yet admitted (by name) and admitted (latest first), leaving voided ones out', () => {
    const g = guestList(LIST, [], '')
    expect(ids(g.notYetAdmitted)).toEqual(['RES-CCCCCC', 'RES-AAAAAA'])
    expect(ids(g.admitted)).toEqual(['RES-BBBBBB', 'RES-EEEEEE'])
    expect(ids(g.voided)).toEqual(['RES-DDDDDD'])
  })

  it('counts reservations and guests for each tab, never counting voided ones', () => {
    const g = guestList(LIST, [], '')
    expect(g.counts).toEqual({
      notYetAdmitted: { reservations: 2, guests: 5 },
      admitted: { reservations: 2, guests: 3 },
      voided: 1,
    })
  })

  it("counts this phone's Offline scans as admitted, at the time they were scanned", () => {
    const g = guestList(LIST, [{ reservationId: 'RES-AAAAAA', scannedAt: '2027-01-30T13:50:00Z' }], '')
    expect(ids(g.notYetAdmitted)).toEqual(['RES-CCCCCC'])
    expect(g.admitted[0]).toMatchObject({ reservationId: 'RES-AAAAAA', admittedAt: '2027-01-30T13:50:00Z' })
  })

  it('describes the tickets of each row', () => {
    const g = guestList(LIST, [], '')
    expect(g.admitted[0]).toMatchObject({ buyerName: 'amal Silva', guests: 2, ticketSummary: '1× General, 1× VIP' })
  })

  it.each([
    ['part of a name, in any case', 'PERERA', ['RES-AAAAAA']],
    ['a reservation code', 'res-cccccc', ['RES-CCCCCC']],
    ['a code without its RES- prefix', 'cccc', ['RES-CCCCCC']],
    ['surrounding spaces', '  kasun ', ['RES-CCCCCC']],
  ])('finds people by %s', (_name, query, found) => {
    const g = guestList(LIST, [], query as string)
    expect(ids([...g.notYetAdmitted, ...g.admitted, ...g.voided])).toEqual(found)
  })

  it('keeps showing the event totals in the counts while searching', () => {
    const g = guestList(LIST, [], 'perera')
    expect(g.counts.notYetAdmitted).toEqual({ reservations: 2, guests: 5 })
    expect(g.counts.admitted).toEqual({ reservations: 2, guests: 3 })
  })
})

describe("guestList: a Reservation's Tables", () => {
  it('names the Tables in the ticket summary', () => {
    const list: GateList = { ...LIST, reservations: {
      'RES-FFFFFF': { buyerName: 'Fathima', void: false, admittedAt: null, items: [
        { ticket_type_name: 'General', quantity: 2, tables: [], guests_per_table: null },
        { ticket_type_name: 'VIP', quantity: 2, tables: ['A1', 'A4'], guests_per_table: 8 },
      ] },
    } }
    const row = guestList(list, [], '').notYetAdmitted[0]
    expect(row.ticketSummary).toBe('2× General, 2× VIP (Tables A1, A4)')
    // Counted as guests, like the Door count: 2 standing + 2 Tables of 8.
    expect(row.guests).toBe(18)
  })

  it('says "Tables" when several were typed as one number, like the ticket card', () => {
    const list: GateList = { ...LIST, reservations: {
      'RES-FFFFFF': { buyerName: 'Fathima', void: false, admittedAt: null, items: [
        { ticket_type_name: 'VIP', quantity: 2, tables: ['A1, A2'], guests_per_table: 8 },
      ] },
    } }
    expect(guestList(list, [], '').notYetAdmitted[0].ticketSummary).toBe('2× VIP (Tables A1, A2)')
  })
})
