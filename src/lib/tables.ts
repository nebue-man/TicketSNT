// Tables (GLOSSARY.md: Table; ADR-0007). Pure: used by the admin form, the
// gate phone, the ticket card and the server alike.

/** One Tier's tickets in a Reservation. tables/guests_per_table are absent in Gate lists from before Tables. */
export interface TicketLine {
  ticket_type_name: string
  quantity: number
  tables?: string[]
  guests_per_table?: number | null
}

export const MAX_TABLES_PER_TIER = 200
const LABEL = /^[A-Z0-9][A-Z0-9 -]{0,9}$/
const RANGE = /^([A-Z]*)(\d+)\s*[-–]\s*([A-Z]*)(\d+)$/

export type TableListResult = { ok: true; labels: string[] } | { ok: false; error: string }

/**
 * Reads the admin's list of Tables: labels separated by commas or new lines, and
 * ranges of numbered Tables such as A1-A10. Labels are stored in capitals.
 * The database checks the same label rules (0014), plus the event-wide ones.
 */
export function parseTableList(text: string): TableListResult {
  const labels: string[] = []
  for (const raw of text.split(/[,\n]/)) {
    const part = raw.trim().replace(/\s+/g, ' ').toUpperCase()
    if (!part) continue
    const range = RANGE.exec(part)
    if (range && range[1] === range[3]) {
      const [from, to] = [Number(range[2]), Number(range[4])]
      if (from > to) return { ok: false, error: `"${raw.trim()}" counts backwards` }
      if (to - from + labels.length >= MAX_TABLES_PER_TIER) return { ok: false, error: `At most ${MAX_TABLES_PER_TIER} Tables per tier` }
      for (let n = from; n <= to; n++) labels.push(range[1] + n)
    } else {
      labels.push(part)
    }
  }
  if (labels.length === 0) return { ok: false, error: 'List at least one Table' }
  if (labels.length > MAX_TABLES_PER_TIER) return { ok: false, error: `At most ${MAX_TABLES_PER_TIER} Tables per tier` }

  const seen = new Set<string>()
  for (const label of labels) {
    if (!LABEL.test(label)) return { ok: false, error: `"${label}" isn't a Table label: use up to 10 letters, digits, spaces or hyphens` }
    if (seen.has(label)) return { ok: false, error: `${label} is listed twice` }
    seen.add(label)
  }
  return { ok: true, labels }
}

/** A Reservation's Tables as staff and buyers see them: one line per table Tier. */
export function tableLines(items: readonly TicketLine[]): string[] {
  const lines: string[] = []
  for (const item of items) {
    const tables = item.tables ?? []
    if (tables.length === 0) continue
    const many = tables.length > 1
    const guests = item.guests_per_table ? ` · up to ${item.guests_per_table} guests${many ? ' each' : ''}` : ''
    lines.push(`${many ? 'Tables' : 'Table'} ${tables.join(', ')}${guests}`)
  }
  return lines
}

/** How many people a Tier's tickets admit, for the Door count: a Table counts as its Guests per Table. */
export function guestsIn(item: { quantity: number; guests_per_table?: number | null }): number {
  return item.quantity * (item.guests_per_table ?? 1)
}

/**
 * Reads one Tier's tickets as the server sends them. The Table fields are kept
 * only when present, so Gate lists saved before Tables still read. null if it
 * isn't a ticket line at all.
 */
export function readTicketLine(v: unknown): TicketLine | null {
  if (!v || typeof v !== 'object') return null
  const i = v as Record<string, unknown>
  if (typeof i.ticket_type_name !== 'string' || typeof i.quantity !== 'number' || !Number.isFinite(i.quantity)) return null
  const line: TicketLine = { ticket_type_name: i.ticket_type_name, quantity: i.quantity }
  if (Array.isArray(i.tables)) line.tables = i.tables.filter((t): t is string => typeof t === 'string')
  if ('guests_per_table' in i) line.guests_per_table = typeof i.guests_per_table === 'number' ? i.guests_per_table : null
  return line
}
