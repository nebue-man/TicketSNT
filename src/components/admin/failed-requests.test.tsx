// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { AddTierForm } from './AddTierForm'
import { TiersList } from './TiersList'
import { ReservationRow } from './ReservationRow'
import type { TicketType } from '@/types/database'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const TIER: TicketType = { id: 'tt1', event_id: 'ev1', name: 'General', price: 300, capacity: 100, sold: 0, sort_order: 0, guests_per_table: null }
const enabled = (name: string) => !(screen.getByRole('button', { name }) as HTMLButtonElement).disabled

describe.each([
  ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['a reply that is not JSON', () => Promise.resolve(new Response('<html>', { status: 502 }))],
])('admin actions with %s', (_name, reply) => {
  beforeEach(() => { vi.stubGlobal('fetch', reply); vi.stubGlobal('confirm', () => true) })
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('adding a tier shows an error and can be tried again', async () => {
    render(<AddTierForm eventId="ev1" existingSortOrder={0} />)
    fireEvent.change(screen.getByLabelText('Tier name'), { target: { value: 'VIP' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add tier' }))
    await screen.findByRole('alert')
    expect(enabled('Add tier')).toBe(true)
  })

  it('saving a tier shows an error and can be tried again', async () => {
    render(<TiersList eventId="ev1" tiers={[TIER]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save tier' }))
    await screen.findByRole('alert')
    expect(enabled('Save tier')).toBe(true)
  })

  it('deleting a tier shows an error and can be tried again', async () => {
    render(<TiersList eventId="ev1" tiers={[TIER]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await screen.findByRole('alert')
    expect(enabled('Delete')).toBe(true)
  })

  it('voiding a reservation shows an error', async () => {
    const r = {
      id: 'RES-AAAAAA', buyer_name: 'Amal', buyer_email: 'a@example.com', buyer_phone: '077', buyer_nic: '1',
      status: 'confirmed', created_at: '2026-12-11T00:00:00Z', items: [],
    } as unknown as ComponentProps<typeof ReservationRow>['reservation']
    render(<ReservationRow reservation={r} />)
    fireEvent.click(screen.getByRole('button', { name: /void/i }))
    await screen.findByText(/something went wrong/i)
  })
})
