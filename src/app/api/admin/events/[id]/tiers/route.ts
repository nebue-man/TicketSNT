import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { createTier, deleteTier, setTierGuests } from '@/lib/data/admin/tiers'
import { readGuestsBody, guestsRefusalMessage } from '@/lib/admin/table-messages'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await requireAuth('admin')
  const { id: eventId } = await params
  const body = await req.json() as Record<string, unknown>

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const price = typeof body.price === 'number' && body.price >= 0 ? body.price : null
  const capacity = typeof body.capacity === 'number' && body.capacity >= 1 ? body.capacity : null
  const sort_order = typeof body.sort_order === 'number' ? body.sort_order : 0
  const guests = readGuestsBody(body)
  if ('error' in guests) return NextResponse.json({ error: guests.error }, { status: 422 })

  if (!name || price === null || capacity === null) {
    return NextResponse.json({ error: 'name, price, capacity are required' }, { status: 422 })
  }

  const result = await createTier(eventId, { name, price, capacity, sort_order })
  if (!result.ok) return NextResponse.json({ error: 'Failed to create tier' }, { status: 500 })

  if (guests.given && guests.guestsPerTable !== null) {
    const set = await setTierGuests(result.id, guests.guestsPerTable)
    if (!set.ok) {
      // Don't leave a standing Tier behind that the admin meant to come with a table: nothing can have been sold yet.
      const removed = await deleteTier(result.id)
      if (!removed.ok) console.error('[tiers] could not remove tier after setting its table failed:', result.id, removed.reason)
      if (set.reason === 'failed') return NextResponse.json({ error: 'Failed to create tier' }, { status: 500 })
      return NextResponse.json({ error: guestsRefusalMessage(set) }, { status: 422 })
    }
  }

  return NextResponse.json({ ok: true, id: result.id }, { status: 201 })
}
