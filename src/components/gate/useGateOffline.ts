'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { decideOfflineScan, offlineDoorCount, toGateList, type GateList, type OfflineScanOutcome } from '@/lib/gate-offline/gate-list'
import type { OfflineScanning } from '@/lib/gate-scan/phone'
import { gateFetchFailure, downloadFailureMessage, uploadFailureMessage, type GateFetchFailure } from '@/lib/gate-offline/gate-fetch'
import {
  readGateState, writeGateState, readGatePhone, saveGatePhoneName, gatePhoneLabel,
  EMPTY_GATE_STATE, type GateState, type GatePhone,
} from '@/lib/gate-offline/gate-store'

// Timeouts: a quick list update when switching to offline (the network is
// probably failing — don't keep staff waiting), longer for a deliberate download
// or upload of a few thousand rows.
const QUICK_UPDATE_MS = 4000
const DOWNLOAD_MS = 20000
const UPLOAD_MS = 20000
const GUEST_LIST_MS = 8000

export interface UploadSummary {
  recorded: number
  doubleEntries: number
  voided: number
  rejected: number
}

export type OfflineAction = 'download' | 'go_offline' | 'go_online' | null

type ListFetch = { list: GateList } | { failure: GateFetchFailure; status: number | null }

async function postJson(url: string, body: unknown, timeoutMs: number): Promise<{ ok: boolean; status: number; redirected: boolean; data: unknown }> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      cache: 'no-store',
    })
    const data = await res.json().catch(() => null)
    return { ok: res.ok, status: res.status, redirected: res.redirected, data }
  } finally {
    clearTimeout(timer)
  }
}

/** Offline gate mode state and actions for one event (ADR-0004). */
export function useGateOffline(eventId: string, pin: string) {
  const [state, setState] = useState<GateState>(EMPTY_GATE_STATE)
  const [phone, setPhone] = useState<GatePhone | null>(null)
  const [action, setAction] = useState<OfflineAction>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)
  const stateRef = useRef(state)

  const commit = useCallback((next: GateState) => {
    writeGateState(eventId, next) // throws if the phone can't store it
    stateRef.current = next
    setState(next)
  }, [eventId])

  // Load what this phone already has (after hydration — the server has no
  // localStorage), then re-check the 12 h wipe every minute.
  useEffect(() => {
    const load = () => {
      const s = readGateState(eventId)
      stateRef.current = s
      setState(s)
      setPhone(readGatePhone())
    }
    const first = setTimeout(load, 0)
    const t = setInterval(load, 60_000)
    return () => { clearTimeout(first); clearInterval(t) }
  }, [eventId])

  const fetchList = useCallback(async (timeoutMs: number): Promise<ListFetch> => {
    let res: Awaited<ReturnType<typeof postJson>> | null
    try {
      res = await postJson('/api/gate/list', { eventId, gatePin: pin }, timeoutMs)
    } catch {
      res = null
    }
    const failure = gateFetchFailure(res)
    if (failure || !res) return { failure: failure ?? 'no_connection', status: res?.status ?? null }
    const list = toGateList(res.data)
    // A good reply that isn't a gate list is the server's fault.
    return list ? { list } : { failure: 'server_error', status: res.status }
  }, [eventId, pin])

  const nameThisPhone = useCallback((name: string) => {
    if (!name.trim()) return
    setPhone(saveGatePhoneName(name))
  }, [])

  const saveList = useCallback((list: GateList) => {
    try {
      commit({ ...stateRef.current, list, listDownloadedAt: new Date().toISOString() })
      return true
    } catch {
      setMessage({ tone: 'warn', text: "This phone couldn't store the gate list (storage full or blocked)." })
      return false
    }
  }, [commit])

  const download = useCallback(async () => {
    setAction('download'); setMessage(null)
    const got = await fetchList(DOWNLOAD_MS)
    if ('failure' in got) setMessage({ tone: 'warn', text: downloadFailureMessage(got.failure, got.status) })
    else if (saveList(got.list)) setMessage({ tone: 'ok', text: 'Gate list downloaded.' })
    setAction(null)
  }, [fetchList, saveList])

  /**
   * For the Guest list: online, refresh the Gate list first so it includes other
   * gates' Admissions. Offline, or if that fails, the saved list is used.
   * Returns why it couldn't refresh, or null.
   */
  const refreshForGuestList = useCallback(async (): Promise<string | null> => {
    if (stateRef.current.mode === 'offline') return null
    const got = await fetchList(GUEST_LIST_MS)
    if ('failure' in got) return downloadFailureMessage(got.failure, got.status)
    return saveList(got.list) ? null : "This phone couldn't store the gate list (storage full or blocked)."
  }, [fetchList, saveList])

  /** Tries a quick list update first; goes offline with the list it has if that fails. */
  const goOffline = useCallback(async () => {
    setAction('go_offline'); setMessage(null)
    const fresh = await fetchList(QUICK_UPDATE_MS)
    if ('list' in fresh) saveList(fresh.list)
    const current = stateRef.current
    if (!current.list) {
      setMessage({ tone: 'warn', text: 'No gate list on this phone — download it while online before using offline mode.' })
    } else {
      try {
        commit({ ...current, mode: 'offline' })
        setMessage('list' in fresh
          ? { tone: 'ok', text: 'Offline mode on. Gate list was just updated.' }
          : { tone: 'warn', text: "Offline mode on. Couldn't update the gate list — using the one already on this phone." })
      } catch {
        setMessage({ tone: 'warn', text: "This phone can't store offline scans (storage full or blocked). Stay online." })
      }
    }
    setAction(null)
  }, [fetchList, saveList, commit])

  /**
   * Uploads Offline scans; stays offline until the server has every one.
   * Scanning goes on during an upload, so it repeats for scans made meanwhile.
   * Uploaded scans stay on the phone until then: if a later upload fails, the
   * Gate list doesn't show them yet and the phone must still know them.
   * Uploading one again is harmless (ADR-0004).
   */
  const goOnline = useCallback(async (): Promise<UploadSummary | null> => {
    setAction('go_online'); setMessage(null)
    const summary: UploadSummary = { recorded: 0, doubleEntries: 0, voided: 0, rejected: 0 }
    const sent = new Set<string>()
    const unsent = () => stateRef.current.scans.filter(s => !sent.has(s.reservationId))

    for (let scans = unsent(); scans.length > 0; scans = unsent()) {
      if (!phone) {
        setMessage({ tone: 'warn', text: 'Name this phone first.' })
        setAction(null)
        return null
      }
      let res
      try {
        res = await postJson('/api/gate/offline-scans',
          { eventId, gatePin: pin, gatePhone: gatePhoneLabel(phone), scans }, UPLOAD_MS)
      } catch {
        res = null
      }
      // Only a real upload result may clear the phone's scans. A redirect to the
      // login page (ended session) or any other reply keeps them.
      const uploaded = (res?.data as { results?: { result: string }[] } | null)?.results
      const failure = gateFetchFailure(res) ?? (Array.isArray(uploaded) ? null : 'server_error')
      if (failure || !Array.isArray(uploaded)) {
        setMessage({ tone: 'warn', text: uploadFailureMessage(failure ?? 'server_error', res?.status ?? null, stateRef.current.scans.length) })
        setAction(null)
        return null
      }
      summary.recorded += uploaded.filter(r => r.result === 'recorded' || r.result === 'already_uploaded').length
      summary.doubleEntries += uploaded.filter(r => r.result === 'double_entry').length
      summary.voided += uploaded.filter(r => r.result === 'voided').length
      summary.rejected += uploaded.filter(r => r.result === 'rejected').length
      for (const s of scans) sent.add(s.reservationId)
    }

    // Nothing awaited since the last check, so no scan can slip in between.
    commit({ ...stateRef.current, mode: 'online', scans: [] })
    const fresh = await fetchList(QUICK_UPDATE_MS)
    if ('list' in fresh) saveList(fresh.list)

    const problems = summary.doubleEntries + summary.voided + summary.rejected
    setMessage({
      tone: problems ? 'warn' : 'ok',
      text: sent.size === 0 ? 'Back online.'
        : `Back online. Uploaded ${summary.recorded} admission${summary.recorded === 1 ? '' : 's'}`
          + (problems ? ` · ${problems} reported to the organiser (${summary.doubleEntries} double entr${summary.doubleEntries === 1 ? 'y' : 'ies'})` : '')
          + '.',
    })
    setAction(null)
    return summary
  }, [eventId, pin, phone, commit, fetchList, saveList])

  /**
   * Decides an Offline scan from the Gate list. An Admission is saved on the
   * phone before it is shown, so it can't be lost.
   */
  const scanOffline = useCallback((reservationId: string): OfflineScanOutcome => {
    const current = stateRef.current
    if (!current.list) return { kind: 'denied', reservationId, reason: 'no_gate_list' }
    const outcome = decideOfflineScan(current.list, current.scans, reservationId)
    if (outcome.kind === 'admitted') {
      try {
        commit({ ...current, scans: [...current.scans, { reservationId: outcome.reservationId, scannedAt: new Date().toISOString() }] })
      } catch {
        return { kind: 'denied', reservationId: outcome.reservationId, reason: 'not_saved' }
      }
    }
    return outcome
  }, [commit])

  /** What the gate-scan module asks this phone about offline mode; reads live state, so it never goes stale. */
  const scanning = useMemo<OfflineScanning>(() => ({
    inOfflineMode: () => stateRef.current.mode === 'offline',
    scan: scanOffline,
    // The approximate Door count, including Offline scans just saved.
    count: () => {
      const current = stateRef.current
      return current.list ? offlineDoorCount(current.list, current.scans) : null
    },
  }), [scanOffline])

  return { state, phone, action, message, nameThisPhone, download, goOffline, goOnline, refreshForGuestList, scanning, dismissMessage: () => setMessage(null) }
}
