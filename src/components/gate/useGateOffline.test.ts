// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { useGateOffline } from './useGateOffline'
import { readGateState, saveGatePhoneName, writeGateState } from '@/lib/gate-offline/gate-store'
import type { GateList, OfflineScan } from '@/lib/gate-offline/gate-list'

const entry = { buyerName: 'Amal', items: [], void: false, admittedAt: null }
const list: GateList = {
  eventId: 'ev1',
  doorsAt: new Date().toISOString(),
  generatedAt: new Date().toISOString(),
  reservations: { 'RES-AAAAAA': entry, 'RES-BBBBBB': entry },
}
const first: OfflineScan = { reservationId: 'RES-AAAAAA', scannedAt: '2026-12-01T13:45:00Z' }

const recorded = (scans: OfflineScan[]) => Response.json({ results: scans.map(() => ({ result: 'recorded' })) })

// Node's own localStorage global hides jsdom's, so give the hook one in memory.
function memoryStorage() {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v) },
    removeItem: (k: string) => { m.delete(k) },
  }
}

/** Each upload waits until the test answers it; list downloads get no reply. */
function heldUploads() {
  const uploads: { scans: OfflineScan[]; reply: (r: Response) => void }[] = []
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (url !== '/api/gate/offline-scans') return Promise.reject(new TypeError('no network'))
    const { scans } = JSON.parse(init.body as string) as { scans: OfflineScan[] }
    return new Promise<Response>(reply => { uploads.push({ scans, reply }) })
  })
  return uploads
}

async function offlinePhone() {
  saveGatePhoneName('Gate A')
  writeGateState('ev1', { mode: 'offline', list, listDownloadedAt: list.generatedAt, scans: [first] })
  const { result } = renderHook(() => useGateOffline('ev1', '1234'))
  await waitFor(() => expect(result.current.state.scans).toHaveLength(1))
  return result
}

describe('going online while guests are still being scanned', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()) })
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('uploads an Admission made during the upload before going online', async () => {
    const uploads = heldUploads()
    const phone = await offlinePhone()

    let done!: Promise<unknown>
    act(() => { done = phone.current.goOnline() })
    act(() => { expect(phone.current.scanning.scan('RES-BBBBBB').kind).toBe('admitted') })
    await act(async () => { uploads[0].reply(recorded(uploads[0].scans)) })

    await waitFor(() => expect(uploads).toHaveLength(2))
    expect(uploads[1].scans.map(s => s.reservationId)).toEqual(['RES-BBBBBB'])
    expect(phone.current.state.mode).toBe('offline')

    await act(async () => { uploads[1].reply(recorded(uploads[1].scans)); await done })
    expect(phone.current.state).toMatchObject({ mode: 'online', scans: [] })
    expect(phone.current.message?.text).toContain('Uploaded 2 admissions')
  })

  it('stays offline and remembers every Admission if the second upload fails', async () => {
    const uploads = heldUploads()
    const phone = await offlinePhone()

    let done!: Promise<unknown>
    act(() => { done = phone.current.goOnline() })
    act(() => { phone.current.scanning.scan('RES-BBBBBB') })
    await act(async () => { uploads[0].reply(recorded(uploads[0].scans)) })
    await waitFor(() => expect(uploads).toHaveLength(2))
    await act(async () => { uploads[1].reply(new Response('{}', { status: 500 })); await done })

    expect(phone.current.state.mode).toBe('offline')
    expect(readGateState('ev1').scans.map(s => s.reservationId)).toEqual(['RES-AAAAAA', 'RES-BBBBBB'])
    // Its Gate list doesn't show the uploaded Admission yet, so the phone must.
    expect(phone.current.scanning.scan('RES-AAAAAA').kind).toBe('already_scanned')
  })
})
