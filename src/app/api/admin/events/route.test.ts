import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { EventInsert } from '@/lib/data/admin/events'

const createEvent = vi.fn<(insert: EventInsert) => Promise<{ ok: true; id: string }>>()
vi.mock('@/lib/auth', () => ({ requireAuth: async () => {} }))
vi.mock('@/lib/data/admin/events', () => ({ createEvent: (i: EventInsert) => createEvent(i) }))

const { POST } = await import('./route')

const EVENT = { name: 'Closure', date_time: '2026-12-26T19:00', venue: 'Nuwara Eliya', gate_pin: 'ab12' }

async function create(body: Record<string, unknown>) {
  const res = await POST(new NextRequest('https://tickets.test/api/admin/events', {
    method: 'POST',
    body: JSON.stringify(body),
  }))
  return { status: res.status, body: await res.json() }
}

describe('POST /api/admin/events', () => {
  beforeEach(() => { createEvent.mockReset().mockResolvedValue({ ok: true, id: 'ev1' }) })

  it('creates every event as Published', async () => {
    const { status } = await create(EVENT)
    expect(status).toBe(201)
    expect(createEvent.mock.calls[0][0].status).toBe('published')
  })

  it('ignores a request to create a draft', async () => {
    await create({ ...EVENT, status: 'draft' })
    expect(createEvent.mock.calls[0][0].status).toBe('published')
  })
})
