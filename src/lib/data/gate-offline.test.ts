import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createClient } from '@supabase/supabase-js'

// The real supabase-js client, with only the network faked: these calls must
// work with the library exactly as production runs it.
const net = vi.hoisted(() => ({ calls: [] as string[], body: undefined as unknown }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => createClient('https://project.supabase.co', 'service-key', {
    global: {
      fetch: async (input: RequestInfo | URL) => {
        net.calls.push(String(input))
        return new Response(JSON.stringify(net.body), { status: 200, headers: { 'Content-Type': 'application/json' } })
      },
    },
  }),
}))

const { getGateList, uploadOfflineScans, getOfflineScanIssues } = await import('./gate-offline')

const EVENT = '4eba5dba-0000-4000-8000-000000000000'

describe('gate offline data calls', () => {
  beforeEach(() => { net.calls = [] })

  it('downloads the Gate list through the database', async () => {
    net.body = { code: 'ok', event_id: EVENT, doors_at: '2027-01-30T13:30:00+00:00', generated_at: '2026-12-12T08:00:00Z', reservations: [] }
    expect(await getGateList(EVENT, 'PIN123')).toEqual({ ok: true, payload: net.body })
    expect(net.calls).toEqual(['https://project.supabase.co/rest/v1/rpc/gate_get_list'])
  })

  it('uploads Offline scans through the database', async () => {
    net.body = { code: 'ok', results: [{ reservation_id: 'RES-AAAAAA', result: 'recorded' }] }
    expect(await uploadOfflineScans(EVENT, 'PIN123', 'Gate 1', [{ reservationId: 'RES-AAAAAA', scannedAt: '2026-12-12T08:00:00Z' }]))
      .toEqual({ ok: true, results: [{ reservationId: 'RES-AAAAAA', result: 'recorded' }] })
  })

  it('reads the Offline scan issues through the database', async () => {
    net.body = []
    expect(await getOfflineScanIssues(EVENT)).toEqual([])
  })
})
