import { describe, it, expect, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'

// The real supabase-js client with only the network faked. Like the real API,
// the fake includes a reservation's Scan only when the query asks for it.
const ROWS = [
  { id: 'RES-BBBBBB', buyer_name: 'Amal', status: 'active', scan: { id: 's1' }, reservation_items: [{ quantity: 2, ticket_types: { name: 'General' } }] },
  { id: 'RES-AAAAAA', buyer_name: 'Nimal', status: 'active', scan: null, reservation_items: [{ quantity: 1, ticket_types: null }] },
]
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => createClient('https://project.supabase.co', 'service-key', {
    global: {
      fetch: async (input: RequestInfo | URL) => {
        const select = new URL(String(input)).searchParams.get('select') ?? ''
        const body = ROWS.map(({ scan, ...r }) => (select.includes('scan_logs') ? { ...r, scan_logs: scan } : r))
        return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
      },
    },
  }),
}))

const { getReservationsForEvent } = await import('./reservations')
const EVENT = '4eba5dba-0000-4000-8000-000000000000'

describe('getReservationsForEvent', () => {
  it('marks each Reservation admitted or not, from its Scan', async () => {
    const rows = await getReservationsForEvent(EVENT)
    expect(rows.map(r => [r.id, r.admitted])).toEqual([['RES-BBBBBB', true], ['RES-AAAAAA', false]])
  })

  it('names each ticket type, and a deleted one as such', async () => {
    const rows = await getReservationsForEvent(EVENT)
    expect(rows.map(r => r.items)).toEqual([
      [{ ticket_type_name: 'General', quantity: 2 }],
      [{ ticket_type_name: '(deleted)', quantity: 1 }],
    ])
  })
})
