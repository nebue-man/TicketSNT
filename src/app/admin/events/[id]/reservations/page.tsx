import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getAdminEvent } from '@/lib/data/admin/events'
import { getReservationsForEvent } from '@/lib/data/admin/reservations'
import { buyersList, toBuyerTab, type BuyerTab } from '@/lib/admin/buyers-list'
import { ReservationRow } from '@/components/admin/ReservationRow'
import { SearchInput } from '@/components/admin/SearchInput'
import { AutoRefresh } from '@/components/admin/AutoRefresh'

const REFRESH_MS = 10_000

const TABS: { tab: BuyerTab; label: string }[] = [
  { tab: 'all', label: 'All' },
  { tab: 'not_yet', label: 'Not yet admitted' },
  { tab: 'admitted', label: 'Admitted' },
  { tab: 'voided', label: 'Voided' },
]

const EMPTY: Record<BuyerTab, string> = {
  all: 'No reservations yet.',
  not_yet: 'Everyone has been admitted.',
  admitted: 'No one admitted yet.',
  voided: 'No voided reservations.',
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

interface Props {
  params: Promise<{ id: string }>
  searchParams: Promise<{ q?: string; tab?: string }>
}

export default async function ReservationsPage({ params, searchParams }: Props) {
  const { id } = await params
  const { q = '', tab: rawTab } = await searchParams
  const tab = toBuyerTab(rawTab)

  const [event, reservations] = await Promise.all([
    getAdminEvent(id),
    getReservationsForEvent(id),
  ])
  if (!event) notFound()

  const { rows, counts } = buyersList(reservations, tab, q)
  const hrefFor = (t: BuyerTab) => {
    const qs = new URLSearchParams()
    if (t !== 'all') qs.set('tab', t)
    if (q.trim()) qs.set('q', q.trim())
    const s = qs.toString()
    return `/admin/events/${id}/reservations${s ? `?${s}` : ''}`
  }

  return (
    <div>
      <AutoRefresh everyMs={REFRESH_MS} />
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <Link href={`/admin/events/${id}`} className="navlink">← {event.name}</Link>
          <h1 className="h1 mt-1">Reservations</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <p className="meta flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-accent" aria-hidden="true" />
            Live · updates every 10 s
          </p>
          {/* The Buyers sheet: active Reservations, one tab per Tier (ADR-0010). */}
          <a href={`/api/admin/events/${id}/buyers-sheet`} download className="btn btn-secondary btn-sm">
            Download Excel
          </a>
        </div>
      </div>

      <nav className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2" aria-label="Filter reservations">
        {TABS.map(({ tab: t, label }) => (
          <Link key={t} href={hrefFor(t)} replace scroll={false}
            aria-current={t === tab ? 'page' : undefined}
            className={`card px-4 py-3 block ${t === tab ? 'border-accent' : ''}`}>
            <span className="block text-[15px] font-medium">{label}</span>
            <span className="block meta text-[13px] tabular-nums">
              {plural(counts[t].reservations, 'person', 'people')} · {plural(counts[t].tickets, 'ticket')}
            </span>
          </Link>
        ))}
      </nav>
      <p className="meta text-[13px] mb-6">Gates in offline mode upload their scans when they switch back online.</p>

      <SearchInput defaultValue={q} />

      <p className="meta tabular-nums mt-4" aria-live="polite">
        {rows.length} result{rows.length !== 1 ? 's' : ''}
      </p>

      {rows.length === 0 ? (
        <div className="card p-8 mt-3 text-center">
          <p className="meta">{q.trim() ? 'No reservations match that search.' : EMPTY[tab]}</p>
        </div>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {rows.map(r => <ReservationRow key={r.id} reservation={r} />)}
        </ul>
      )}
    </div>
  )
}
