import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createClient } from '@supabase/supabase-js'

// The real supabase-js client, with only the network faked: every database call
// must work with the library exactly as production runs it. (supabase-js's rpc
// uses `this`; a detached rpc once threw before reaching the database, and the
// gate list download and offline upload answered a bare 500.)
const net = vi.hoisted(() => ({ calls: [] as string[], body: undefined as unknown, status: 200 }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => createClient('https://project.supabase.co', 'service-key', {
    global: {
      fetch: async (input: RequestInfo | URL) => {
        net.calls.push(String(input))
        return new Response(JSON.stringify(net.body), { status: net.status, headers: { 'Content-Type': 'application/json' } })
      },
    },
  }),
}))

const { callDb } = await import('./db')
const { getGateList, uploadOfflineScans, getOfflineScanIssues } = await import('./gate-offline')

const EVENT = '4eba5dba-0000-4000-8000-000000000000'

beforeEach(() => {
  net.calls = []
  net.status = 200
})

describe('callDb on the real supabase-js client', () => {
  it('calls the database function by name', async () => {
    net.body = { answer: 42 }
    expect(await callDb('some_function', { p_x: 1 })).toEqual({ kind: 'ok', data: { answer: 42 } })
    expect(net.calls).toEqual(['https://project.supabase.co/rest/v1/rpc/some_function'])
  })

  it('reads a raised code as a refusal', async () => {
    net.status = 400
    net.body = { code: 'P0001', message: 'capacity_exceeded: General', details: null, hint: null }
    expect(await callDb('some_function', {}, ['capacity_exceeded'])).toEqual({
      kind: 'refused', code: 'capacity_exceeded', detail: 'General',
    })
  })
})

describe('gate offline data calls', () => {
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
