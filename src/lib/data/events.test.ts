import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async () => ({
      data: [
        { id: 'pub', status: 'published' },
        { id: 'old-draft', status: 'draft' },
        { id: 'closed', status: 'closed' },
        { id: 'archived', status: 'archived' },
      ],
      error: null,
    }),
  }),
}))

const { getUpcomingEvents } = await import('./events')

describe('getUpcomingEvents', () => {
  it('lists events in their Sales window: Published ones and leftover drafts, not Closed or Archived', async () => {
    expect((await getUpcomingEvents()).map(e => e.id)).toEqual(['pub', 'old-draft'])
  })
})
