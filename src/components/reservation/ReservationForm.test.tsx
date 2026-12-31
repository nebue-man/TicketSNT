// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { ReservationForm } from './ReservationForm'
import type { Event, TicketType } from '@/types/database'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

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

describe('ReservationForm table number', () => {
  const VIP: TicketType = { ...GENERAL, id: 'tt2', name: 'VIP', guests_per_table: 8 }

  it('asks for a table number only once a table tier is in the booking', () => {
    render(<ReservationForm event={EVENT} ticketTypes={[GENERAL, VIP]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add General' }))
    expect(screen.queryByLabelText(/Table number/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add VIP' }))
    const field = screen.getByLabelText(/Table number/) as HTMLInputElement
    expect(field.maxLength).toBe(40)
    fireEvent.change(field, { target: { value: 'VIP-3 #A' } })
    expect(field.value).toBe('VIP-3 #A')
  })
})

function book(reply: Response) {
  vi.stubGlobal('fetch', async () => reply)
  render(<ReservationForm event={EVENT} ticketTypes={[GENERAL]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Add General' }))
  for (const [label, value] of [['Full name', 'Amal'], ['Email', 'a@example.com'], ['Phone', '077'], ['NIC or passport number', '1']]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  }
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }))
}

describe('ReservationForm problems', () => {
  it('explains a ticket tier that was removed while booking', async () => {
    book(Response.json({ error: 'ticket_type_not_found' }, { status: 400 }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/no longer on sale/)
  })

  it("doesn't download a ticket card without its QR", async () => {
    // A canvas that accepts any drawing, and images that never load.
    const ctx = new Proxy({}, { get: () => () => undefined, set: () => true })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(() => {})
    vi.stubGlobal('Image', class { onerror?: () => void; set src(_: string) { queueMicrotask(() => this.onerror?.()) } })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    book(Response.json({ reservationId: 'RES-AAAAAA', items: [] }, { status: 201 }))
    fireEvent.click(await screen.findByRole('button', { name: /Download ticket card/ }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/couldn't make the ticket card/i)
    expect(toBlob).not.toHaveBeenCalled()
  })

  it('reads and sends the paper time as Sri Lanka time, whatever the device is set to', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T14:00:00Z') })
    render(<ReservationForm event={EVENT} ticketTypes={[GENERAL]} />)
    fireEvent.click(screen.getByRole('button', { name: 'From paper' }))
    expect((screen.getByLabelText('Time on the paper') as HTMLInputElement).value).toBe('2026-12-26T19:30')

    const sent = vi.fn<typeof fetch>(async () => Response.json({ error: 'x' }, { status: 400 }))
    vi.stubGlobal('fetch', sent)
    fireEvent.click(screen.getByRole('button', { name: 'Add General' }))
    for (const [label, value] of [['Full name', 'Amal'], ['Email', 'a@example.com'], ['Phone', '077'], ['NIC or passport number', '1']]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    }
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /^Enter paper sale/ }))
    await screen.findByRole('alert')
    expect(JSON.parse(sent.mock.calls[0][1]?.body as string).door_sale.admitted_at).toBe('2026-12-26T14:00:00.000Z')
  })
})
