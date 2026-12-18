// The Buyers sheet (GLOSSARY.md, ADR-0010): the admin's Excel download of an
// event's active Reservations. A Summary tab, then one tab per Tier in
// Tiers-page order, one row per Reservation per Tier, sorted by buyer name.
import { tabNames, type Cell, type Sheet } from '@/lib/xlsx/write-xlsx'
import { eventTimeToInput } from '@/lib/utils/event-time'

export interface BuyersSheetTier {
  id: string
  name: string
  guests_per_table: number | null
}

/** One active Reservation's tickets of one Tier (migration 0018). */
export interface BuyersSheetLine {
  reservation_id: string
  buyer_name: string
  buyer_phone: string
  buyer_email: string
  nic: string | null
  booked_at: string
  admitted_at: string | null
  door_sale: boolean
  /** null when the Tier no longer exists. */
  ticket_type_id: string | null
  tier_name: string | null
  quantity: number
  guests_per_table: number | null
  table_numbers: string | null
}

export interface BuyersSheetData {
  tiers: BuyersSheetTier[]
  lines: BuyersSheetLine[]
}

export const REMOVED_TIER = 'Removed tier'

export const TIER_COLUMNS = [
  'Reservation ID', 'Buyer name', 'Phone', 'Email', 'NIC', 'Tickets', 'Guests',
  'Table number', 'Other tiers in booking', 'Admitted', 'Door sale', 'Booked at',
] as const
const TIER_WIDTHS = [14, 26, 15, 30, 15, 9, 9, 14, 28, 17, 10, 17]

export const OFFLINE_NOTE = 'Admitted leaves out offline scans that gate phones haven’t uploaded yet.'

const bold = (value: string | number | null): Cell => ({ value, bold: true })

/** A stored time as Sri Lanka time, YYYY-MM-DD HH:MM; '' if there is none. */
function colombo(time: string | null): string {
  return time ? eventTimeToInput(time).replace('T', ' ') : ''
}

const guestsOf = (l: BuyersSheetLine) => l.quantity * (l.guests_per_table ?? 1)

interface Group { title: string; tierId: string | null; lines: BuyersSheetLine[] }

/** The Tiers in Tiers-page order, then the Removed tier if any line has one. */
function groupByTier(data: BuyersSheetData): Group[] {
  const known = new Set(data.tiers.map(t => t.id))
  const groups: Group[] = data.tiers.map(t => ({
    title: t.name, tierId: t.id, lines: data.lines.filter(l => l.ticket_type_id === t.id),
  }))
  const removed = data.lines.filter(l => l.ticket_type_id === null || !known.has(l.ticket_type_id))
  if (removed.length > 0) groups.push({ title: REMOVED_TIER, tierId: null, lines: removed })
  for (const g of groups) {
    g.lines = [...g.lines].sort((a, b) =>
      a.buyer_name.localeCompare(b.buyer_name, 'en', { sensitivity: 'base' }) ||
      a.reservation_id.localeCompare(b.reservation_id))
  }
  return groups
}

/** e.g. "General × 2, VIP × 1" for the Reservation's tickets of other Tiers, in tab order. */
function otherTiers(line: BuyersSheetLine, groups: Group[]): string {
  return groups
    .flatMap(g => g.lines
      .filter(l => l !== line && l.reservation_id === line.reservation_id)
      .map(l => `${g.title} × ${l.quantity}`))
    .join(', ')
}

function tierSheet(name: string, group: Group, groups: Group[]): Sheet {
  const rows: Cell[][] = [TIER_COLUMNS.map(bold)]
  for (const l of group.lines) {
    rows.push([
      l.reservation_id, l.buyer_name, l.buyer_phone, l.buyer_email, l.nic ?? '',
      l.quantity, guestsOf(l), l.table_numbers ?? '', otherTiers(l, groups),
      colombo(l.admitted_at), l.door_sale ? 'Yes' : 'No', colombo(l.booked_at),
    ])
  }
  const lastRow = rows.length
  if (group.lines.length === 0) {
    rows.push(['No bookings'])
  } else {
    const admitted = group.lines.filter(l => l.admitted_at).length
    rows.push([
      bold('Total'), bold(`${group.lines.length} ${group.lines.length === 1 ? 'booking' : 'bookings'}`), bold(null), bold(null), bold(null),
      bold(group.lines.reduce((n, l) => n + l.quantity, 0)),
      bold(group.lines.reduce((n, l) => n + guestsOf(l), 0)),
      bold(null), bold(null), bold(`${admitted} admitted`), bold(null), bold(null),
    ])
  }
  return { name, rows, widths: TIER_WIDTHS, freezeRows: 1, filter: { headerRow: 1, lastRow } }
}

function summarySheet(name: string, event: { name: string; date_time: string }, groups: Group[], now: Date): Sheet {
  const header = ['Tier', 'Bookings', 'Tickets', 'Guests', 'Admitted guests']
  const rows: Cell[][] = [
    [bold(event.name)],
    ['Event date', colombo(event.date_time)],
    ['Downloaded', colombo(now.toISOString())],
    [OFFLINE_NOTE],
    [],
    header.map(bold),
  ]
  for (const g of groups) {
    rows.push([
      g.title,
      g.lines.length,
      g.lines.reduce((n, l) => n + l.quantity, 0),
      g.lines.reduce((n, l) => n + guestsOf(l), 0),
      g.lines.filter(l => l.admitted_at).reduce((n, l) => n + guestsOf(l), 0),
    ])
  }
  const all = groups.flatMap(g => g.lines)
  rows.push([
    // A Reservation with several Tiers is one booking, so the total counts it once.
    bold('Total'),
    bold(new Set(all.map(l => l.reservation_id)).size),
    bold(all.reduce((n, l) => n + l.quantity, 0)),
    bold(all.reduce((n, l) => n + guestsOf(l), 0)),
    bold(all.filter(l => l.admitted_at).reduce((n, l) => n + guestsOf(l), 0)),
  ])
  return { name, rows, widths: [28, 18, 10, 10, 16] }
}

/** The Summary tab, then one tab per Tier (and the Removed tier, if needed). */
export function buyersSheet(event: { name: string; date_time: string }, data: BuyersSheetData, now: Date): Sheet[] {
  const groups = groupByTier(data)
  const [summaryName, ...groupNames] = tabNames(['Summary', ...groups.map(g => g.title)])
  return [
    summarySheet(summaryName, event, groups, now),
    ...groups.map((g, i) => tierSheet(groupNames[i], g, groups)),
  ]
}

/** e.g. New-Year-Show-buyers-2026-12-31.xlsx (the event's date in Sri Lanka time). */
export function buyersSheetFileName(event: { name: string; date_time: string }): string {
  const slug = event.name.normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'event'
  const date = colombo(event.date_time).slice(0, 10)
  return `${slug}-buyers${date ? `-${date}` : ''}.xlsx`
}
