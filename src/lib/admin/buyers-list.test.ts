import { describe, it, expect } from 'vitest'
import { buyersList, toBuyerTab, type BuyerLike } from './buyers-list'

const buyer = (id: string, buyer_name: string, tickets: number, more: Partial<BuyerLike> = {}): BuyerLike => ({
  id, buyer_name, nic: null, status: 'active', admitted: false,
  items: [{ quantity: tickets }],
  ...more,
})

// Newest first, as the database query returns them.
const BUYERS: BuyerLike[] = [
  buyer('RES-EEEEEE', 'Dilani Wickrama', 1, { admitted: true }),
  buyer('RES-DDDDDD', 'Ruwan Jayasuriya', 4, { status: 'void', admitted: true }),
  buyer('RES-CCCCCC', 'Kasun Fernando', 3, { nic: '200012345678' }),
  buyer('RES-BBBBBB', 'Amal Silva', 2, { admitted: true }),
  buyer('RES-AAAAAA', 'Nimal Perera', 2),
]

const ids = (rows: { id: string }[]) => rows.map(r => r.id)

describe('buyersList', () => {
  it('shows every reservation under All, newest first', () => {
    expect(ids(buyersList(BUYERS, 'all', '').rows)).toEqual(['RES-EEEEEE', 'RES-DDDDDD', 'RES-CCCCCC', 'RES-BBBBBB', 'RES-AAAAAA'])
  })

  it.each([
    ['not_yet', ['RES-CCCCCC', 'RES-AAAAAA']],
    ['admitted', ['RES-EEEEEE', 'RES-BBBBBB']],
    // Admitted, then voided: it's Voided, not Admitted.
    ['voided', ['RES-DDDDDD']],
  ] as const)('narrows to the %s tab', (tab, found) => {
    expect(ids(buyersList(BUYERS, tab, '').rows)).toEqual(found)
  })

  it('counts people and tickets for each tab, voided ones only under Voided', () => {
    expect(buyersList(BUYERS, 'all', '').counts).toEqual({
      all: { reservations: 5, tickets: 12 },
      not_yet: { reservations: 2, tickets: 5 },
      admitted: { reservations: 2, tickets: 3 },
      voided: { reservations: 1, tickets: 4 },
    })
  })

  it.each([
    ['part of a name, in any case', 'perera', ['RES-AAAAAA']],
    ['a NIC', '2000123', ['RES-CCCCCC']],
    ['a reservation code, with spaces around it', '  res-bbbbbb ', ['RES-BBBBBB']],
  ])('searches by %s', (_name, query, found) => {
    expect(ids(buyersList(BUYERS, 'all', query as string).rows)).toEqual(found)
  })

  it('searches within the chosen tab', () => {
    expect(ids(buyersList(BUYERS, 'admitted', 'perera').rows)).toEqual([])
  })

  it('keeps the counts as event totals while searching', () => {
    expect(buyersList(BUYERS, 'all', 'perera').counts.all).toEqual({ reservations: 5, tickets: 12 })
  })
})

describe('toBuyerTab', () => {
  it('reads a tab from the URL, falling back to All', () => {
    expect(toBuyerTab('admitted')).toBe('admitted')
    expect(toBuyerTab('nonsense')).toBe('all')
    expect(toBuyerTab(undefined)).toBe('all')
  })
})
