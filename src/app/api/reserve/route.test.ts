import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { EventStatus } from '@/types/database'

// The event the database returns, and the reservation writer behind the route.
const t = vi.hoisted(() => ({ status: 'published' as EventStatus }))
const createReservation = vi.fn(async () => ({ ok: true as const, reservationId: 'RES-AAAAAA' }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: [{ id: 'ev1', status: t.status, max_per_reservation: 6 }], error: null }),
  }),
}))
vi.mock('@/lib/data/reservations', () => ({ createReservation: () => createReservation() }))

const { POST } = await import('./route')

const BOOKING = {
  buyer_name: 'Alice Perera', buyer_email: 'alice@example.com', buyer_phone: '0771234567',
  buyer_nic: '200012345678', items: [{ ticket_type_id: 'tt1', quantity: 2 }], consent: true,
}

async function reserve(status: EventStatus) {
  t.status = status
  const res = await POST(new NextRequest('https://tickets.test/api/reserve?eventId=ev1', {
    method: 'POST',
    body: JSON.stringify(BOOKING),
  }))
  return res.status
}

describe('POST /api/reserve — Sales window', () => {
  beforeEach(() => { createReservation.mockClear() })

  it('takes a Reservation for a Published event', async () => {
    expect(await reserve('published')).toBe(201)
    expect(createReservation).toHaveBeenCalledOnce()
  })

  it('takes a Reservation for a leftover draft, which sells like a Published event', async () => {
    expect(await reserve('draft')).toBe(201)
  })

  it.each(['closed', 'archived'] as const)('refuses a Reservation for a %s event', async status => {
    expect(await reserve(status)).toBe(400)
    expect(createReservation).not.toHaveBeenCalled()
  })
})
