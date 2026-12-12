'use client'

import { useEffect, useMemo, useState } from 'react'
import { guestList, type GuestRow } from '@/lib/gate-offline/guest-list'
import type { useGateOffline } from './useGateOffline'
import { timeOf } from './gate-time'

type Tab = 'not_yet' | 'admitted'

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

/**
 * Who is admitted and who isn't yet, from this phone's Gate list plus its own
 * Offline scans. View-only. Online, it refreshes the Gate list first.
 */
export function GuestListView({ offline, onClose }: { offline: ReturnType<typeof useGateOffline>; onClose: () => void }) {
  const { state, refreshForGuestList } = offline
  const [tab, setTab] = useState<Tab>('not_yet')
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(state.mode !== 'offline')
  const [note, setNote] = useState<string | null>(null)
  const [showVoided, setShowVoided] = useState(false)

  useEffect(() => {
    let live = true
    void refreshForGuestList().then(problem => {
      if (!live) return
      setNote(problem)
      setRefreshing(false)
    })
    return () => { live = false }
  }, [refreshForGuestList])

  // Close with the phone's back gesture or Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const guests = useMemo(
    () => (state.list ? guestList(state.list, state.mode === 'offline' ? state.scans : [], query) : null),
    [state.list, state.scans, state.mode, query],
  )
  const rows = guests ? (tab === 'not_yet' ? guests.notYetAdmitted : guests.admitted) : []

  return (
    <div className="fixed inset-0 z-50 bg-bg flex flex-col animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="guest-list-h">
      <div className="max-w-[480px] w-full mx-auto px-6 pt-6 flex flex-col min-h-0 flex-1">
        <div className="flex items-center justify-between gap-4 mb-1">
          <h2 id="guest-list-h" className="h2">Guest list</h2>
          <button onClick={onClose} className="btn btn-secondary btn-sm">Close</button>
        </div>
        <p className="meta mb-3" role="status">
          {refreshing ? 'Updating the gate list…'
            : !state.listDownloadedAt ? 'No gate list on this phone'
            : `As of ${timeOf(state.listDownloadedAt)}${state.mode === 'offline' ? ' · offline: other gates’ scans since then aren’t shown' : ''}`}
        </p>
        {note && <p className="text-[14px] text-warn mb-3" role="status">{note}{state.list ? ' Showing the list already on this phone.' : ''}</p>}

        {guests && (
          <>
            <div className="grid grid-cols-2 gap-2 mb-3" role="tablist">
              <TabButton active={tab === 'not_yet'} onClick={() => setTab('not_yet')}
                label="Not yet admitted" count={guests.counts.notYetAdmitted} />
              <TabButton active={tab === 'admitted'} onClick={() => setTab('admitted')}
                label="Admitted" count={guests.counts.admitted} />
            </div>
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search name or reservation code"
              aria-label="Search name or reservation code"
              className="input mb-3"
            />
          </>
        )}

        <div className="flex-1 overflow-y-auto pb-[max(24px,env(safe-area-inset-bottom))]">
          {guests && rows.length === 0 && (
            <p className="meta py-6 text-center">
              {query.trim() ? 'No one matches that search.' : tab === 'not_yet' ? 'Everyone has been admitted.' : 'No one admitted yet.'}
            </p>
          )}
          <ul>
            {rows.map(r => <GuestItem key={r.reservationId} row={r} />)}
          </ul>

          {guests && guests.counts.voided > 0 && (
            <div className="mt-4">
              <button onClick={() => setShowVoided(v => !v)} className="meta underline" aria-expanded={showVoided}>
                {plural(guests.counts.voided, 'voided reservation')} — can’t be admitted {showVoided ? '▲' : '▼'}
              </button>
              {showVoided && (
                <ul className="mt-2 opacity-70">
                  {guests.voided.length === 0
                    ? <li className="meta py-2">No voided reservation matches that search.</li>
                    : guests.voided.map(r => <GuestItem key={r.reservationId} row={r} voided />)}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function TabButton({ active, onClick, label, count }: {
  active: boolean; onClick: () => void; label: string; count: { reservations: number; tickets: number }
}) {
  return (
    <button role="tab" aria-selected={active} onClick={onClick}
      className={`btn h-auto py-2 px-3 flex-col items-start text-left ${active ? '' : 'btn-secondary'}`}>
      <span className="text-[15px] font-medium">{label}</span>
      <span className="text-[13px] opacity-80 tabular-nums">
        {plural(count.reservations, 'person', 'people')} · {plural(count.tickets, 'ticket')}
      </span>
    </button>
  )
}

function GuestItem({ row, voided = false }: { row: GuestRow; voided?: boolean }) {
  return (
    <li className="py-3 border-b border-line flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium truncate">{row.buyerName || 'No name'}</p>
        <p className="meta text-[13px]">
          <span className="mono">{row.reservationId}</span> · {row.ticketSummary || plural(row.tickets, 'ticket')}
        </p>
      </div>
      <span className="text-[13px] text-muted tabular-nums shrink-0 pt-0.5">
        {voided ? 'Voided' : row.admittedAt ? timeOf(row.admittedAt) : ''}
      </span>
    </li>
  )
}
