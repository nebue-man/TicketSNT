import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { EventInsert } from '@/lib/data/admin/events'

const updateEvent = vi.fn<(id: string, patch: Partial<EventInsert>) => Promise<{ ok: true }>>()
const deleteEvent = vi.fn<(id: string) => Promise<{ ok: true }>>()
const restoreEvent = vi.fn<(id: string) => Promise<{ ok: true } | { ok: false; reason: 'not_deleted' }>>()
vi.mock('@/lib/auth', () => ({ requireAuth: async () => {} }))
vi.mock('@/lib/data/admin/events', () => ({
  updateEvent: (id: string, patch: Partial<EventInsert>) => updateEvent(id, patch),
  deleteEvent: (id: string) => deleteEvent(id),
  restoreEvent: (id: string) => restoreEvent(id),
}))

const { PATCH, POST, DELETE } = await import('./route')
const params = { params: Promise.resolve({ id: 'ev1' }) }
const url = 'https://tickets.test/api/admin/events/ev1'

async function act(action: string) {
  return POST(new NextRequest(url, { method: 'POST', body: JSON.stringify({ action }) }), params)
}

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

describe('Delete and Restore', () => {
  beforeEach(() => {
    deleteEvent.mockReset().mockResolvedValue({ ok: true })
    restoreEvent.mockReset().mockResolvedValue({ ok: true })
  })

  it('DELETE hides the event through deleteEvent', async () => {
    const res = await DELETE(new NextRequest(url, { method: 'DELETE' }), params)
    expect(res.status).toBe(200)
    expect(deleteEvent).toHaveBeenCalledWith('ev1')
  })

  it('restores a deleted event', async () => {
    expect((await act('restore')).status).toBe(200)
    expect(restoreEvent).toHaveBeenCalledWith('ev1')
  })

  it('answers 409 when restoring an event that is not deleted', async () => {
    restoreEvent.mockResolvedValue({ ok: false, reason: 'not_deleted' })
    const res = await act('restore')
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'This event isn’t deleted.' })
  })

  it.each(['close', 'archive'])('no longer knows the %j action', async action => {
    expect((await act(action)).status).toBe(400)
  })
})
