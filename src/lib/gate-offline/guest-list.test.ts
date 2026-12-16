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

  it('counts people and tickets for each tab, never counting voided tickets', () => {
    const g = guestList(LIST, [], '')
    expect(g.counts).toEqual({
      notYetAdmitted: { reservations: 2, tickets: 5 },
      admitted: { reservations: 2, tickets: 3 },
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
    expect(g.admitted[0]).toMatchObject({ buyerName: 'amal Silva', tickets: 2, ticketSummary: '1× General, 1× VIP' })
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
    expect(g.counts.notYetAdmitted).toEqual({ reservations: 2, tickets: 5 })
    expect(g.counts.admitted).toEqual({ reservations: 2, tickets: 3 })
  })
})
