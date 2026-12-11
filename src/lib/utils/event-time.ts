// Event times are typed and shown in Sri Lanka time, which has no daylight
// saving, so a fixed +05:30 offset is exact. The admin form's datetime-local
// input gives a time with no zone (YYYY-MM-DDTHH:MM); passed to Postgres as is,
// it would be read as UTC and the event would move 5 h 30 m on every save.

const COLOMBO_OFFSET = '+05:30'
const COLOMBO_OFFSET_MS = (5 * 60 + 30) * 60 * 1000
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
const ZONED = /(Z|[+-]\d{2}:?\d{2})$/i

/** A form time (Sri Lanka time, no zone) as a UTC ISO string; null if it isn't a real time. */
export function eventTimeFromInput(input: string): string | null {
  const value = input.trim()
  if (ZONED.test(value)) {
    const d = new Date(value)
    return isNaN(d.getTime()) ? null : d.toISOString()
  }

  const m = LOCAL.exec(value)
  if (!m) return null
  const [, y, mo, d, h, mi, s = '00'] = m
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${COLOMBO_OFFSET}`)
  if (isNaN(date.getTime())) return null
  // Date rolls 30 Feb over to 2 Mar; refuse days that don't exist.
  if (eventTimeToInput(date.toISOString()) !== `${y}-${mo}-${d}T${h}:${mi}`) return null
  return date.toISOString()
}

/** A stored event time as a datetime-local value in Sri Lanka time; '' if it can't be read. */
export function eventTimeToInput(stored: string): string {
  const ms = new Date(stored).getTime()
  if (isNaN(ms)) return ''
  return new Date(ms + COLOMBO_OFFSET_MS).toISOString().slice(0, 16)
}
