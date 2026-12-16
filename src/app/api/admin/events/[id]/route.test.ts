import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { EventInsert } from '@/lib/data/admin/events'

const updateEvent = vi.fn<(id: string, patch: Partial<EventInsert>) => Promise<{ ok: true }>>()
vi.mock('@/lib/auth', () => ({ requireAuth: async () => {} }))
vi.mock('@/lib/data/admin/events', () => ({
  updateEvent: (id: string, patch: Partial<EventInsert>) => updateEvent(id, patch),
  closeEvent: vi.fn(), deleteEvent: vi.fn(), archiveEvent: vi.fn(), restoreEvent: vi.fn(),
}))

const { PATCH } = await import('./route')

async function edit(body: Record<string, unknown>) {
  const res = await PATCH(
    new NextRequest('https://tickets.test/api/admin/events/ev1', { method: 'PATCH', body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: 'ev1' }) },
  )
  return res.status
}

describe('PATCH /api/admin/events/[id]', () => {
  beforeEach(() => { updateEvent.mockReset().mockResolvedValue({ ok: true }) })

  it.each(['draft', 'published'])('never changes the status, even when asked for %j', async status => {
    expect(await edit({ name: 'Closure', status })).toBe(200)
    expect(updateEvent).toHaveBeenCalledWith('ev1', { name: 'Closure' })
  })
})
