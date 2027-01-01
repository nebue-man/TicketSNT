// Tables (GLOSSARY.md: Table; ADR-0008). Pure: used by the booking form, the
// gate phone, the ticket card and the server alike.

/** One Tier's tickets in a Reservation. tables/guests_per_table are absent in Gate lists from before Tables. */
export interface TicketLine {
  ticket_type_name: string
  quantity: number
  tables?: string[]
  guests_per_table?: number | null
}

/** The most characters a typed table number may have (the database checks the same, 0016). */
export const TABLE_NUMBER_MAX = 40

/**
 * Reads the table number staff typed on the booking form: any letters, digits
 * and symbols, trimmed, spaces inside kept as one. Blank or absent is null (it's
 * optional). Refuses anything that isn't text, or is longer than TABLE_NUMBER_MAX.
 */
export function readTableNumber(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null }
  if (typeof raw !== 'string') return { ok: false, error: 'Table number must be text' }
  // eslint-disable-next-line no-control-regex
  const value = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!value) return { ok: true, value: null }
  if (value.length > TABLE_NUMBER_MAX) return { ok: false, error: `Table number can be at most ${TABLE_NUMBER_MAX} characters` }
  return { ok: true, value }
}

/** A Tier's Tables by name: "Table A1", or "Tables A1, A2"; null if it has none. Several may be typed as one number. */
export function tableNames(item: TicketLine): string | null {
  const tables = item.tables ?? []
  if (tables.length === 0) return null
  return `${tables.length > 1 || item.quantity > 1 ? 'Tables' : 'Table'} ${tables.join(', ')}`
}

/** A Reservation's Tables as staff and buyers see them: one line per table Tier. */
export function tableLines(items: readonly TicketLine[]): string[] {
  const lines: string[] = []
  for (const item of items) {
    const names = tableNames(item)
    if (!names) continue
    const many = names.startsWith('Tables ')
    const guests = item.guests_per_table ? ` · up to ${item.guests_per_table} guests${many ? ' each' : ''}` : ''
    lines.push(`${names}${guests}`)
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
