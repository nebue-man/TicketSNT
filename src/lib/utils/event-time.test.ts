import { describe, it, expect } from 'vitest'
import { eventTimeFromInput, eventTimeToInput } from './event-time'

describe('eventTimeFromInput', () => {
  it('reads a form time as Sri Lanka time', () => {
    expect(eventTimeFromInput('2026-12-26T19:00')).toBe('2026-12-26T13:30:00.000Z')
  })

  it('keeps the date when the UTC time falls on the day before', () => {
    expect(eventTimeFromInput('2026-12-26T02:00')).toBe('2026-12-25T20:30:00.000Z')
  })

  it('accepts seconds', () => {
    expect(eventTimeFromInput('2026-12-26T19:00:30')).toBe('2026-12-26T13:30:30.000Z')
  })

  it('accepts a time that already names its zone', () => {
    expect(eventTimeFromInput('2026-12-26T13:30:00.000Z')).toBe('2026-12-26T13:30:00.000Z')
    expect(eventTimeFromInput('2026-12-26T19:00+05:30')).toBe('2026-12-26T13:30:00.000Z')
  })

  it.each(['', 'tomorrow', '2026-12-26', '2026-13-01T10:00', '2026-02-30T10:00', '2026-12-26T25:00'])(
    'refuses %j',
    input => expect(eventTimeFromInput(input)).toBeNull(),
  )
})

describe('eventTimeToInput', () => {
  it('shows a stored time as Sri Lanka time', () => {
    expect(eventTimeToInput('2026-12-26T13:30:00+00:00')).toBe('2026-12-26T19:00')
  })

  it('moves to the next day when Sri Lanka is past midnight', () => {
    expect(eventTimeToInput('2026-12-26T20:00:00Z')).toBe('2026-12-27T01:30')
  })

  it('gives an empty string for a bad time', () => {
    expect(eventTimeToInput('nonsense')).toBe('')
  })

  it('round-trips: saving the form unchanged keeps the same time', () => {
    const stored = eventTimeFromInput('2026-12-26T19:00')!
    let again = stored
    for (let i = 0; i < 3; i++) again = eventTimeFromInput(eventTimeToInput(again))!
    expect(again).toBe(stored)
  })
})
