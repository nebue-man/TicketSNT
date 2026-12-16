// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { ReservationForm } from './ReservationForm'
import type { Event, TicketType } from '@/types/database'

afterEach(cleanup)

const EVENT: Event = {
  id: 'ev1', name: 'Closure', date_time: '2026-12-26T13:30:00Z', venue: 'Nuwara Eliya', description: '',
  cover_image_url: null, status: 'published', gate_pin: 'AB12', max_per_reservation: 2, created_at: '2026-12-11T00:00:00Z',
}
const GENERAL: TicketType = { id: 'tt1', event_id: 'ev1', name: 'General', price: 300, capacity: 100, sold: 0, sort_order: 0, guests_per_table: null }

describe('ReservationForm tickets', () => {
  it('says there are no tickets yet when the event has no ticket tiers', () => {
    render(<ReservationForm event={EVENT} ticketTypes={[]} />)
    expect(screen.getByText(/No tickets yet/)).toBeTruthy()
  })

  it("can't be submitted when the event has no ticket tiers", () => {
    render(<ReservationForm event={EVENT} ticketTypes={[]} />)
    const submit = screen.getByRole('button', { name: /confirm|reserve|sell|record/i }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
  })

  it('lists the ticket tiers when there are some', () => {
    render(<ReservationForm event={EVENT} ticketTypes={[GENERAL]} />)
    expect(screen.getByText('General')).toBeTruthy()
    expect(screen.queryByText(/No tickets yet/)).toBeNull()
  })
})
