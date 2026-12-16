import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { createTier, deleteTier, setTierTables } from '@/lib/data/admin/tiers'
import { readTablesBody, tablesRefusalMessage } from '@/lib/admin/table-messages'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await requireAuth('admin')
  const { id: eventId } = await params
  const body = await req.json() as Record<string, unknown>

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const price = typeof body.price === 'number' && body.price >= 0 ? body.price : null
  const read = readTablesBody(body)
  if ('error' in read) return NextResponse.json({ error: read.error }, { status: 422 })
  const tables = read.given && read.labels ? { labels: read.labels, guestsPerTable: read.guestsPerTable } : null
  // A table Tier gets its capacity only from its Tables (ADR-0007): it starts at 0,
  // so if setting the Tables fails it can't sell anything, even if it can't be removed.
  const capacity = tables
    ? 0
    : typeof body.capacity === 'number' && body.capacity >= 1 ? body.capacity : null
  const sort_order = typeof body.sort_order === 'number' ? body.sort_order : 0

  if (!name || price === null || capacity === null) {
    return NextResponse.json({ error: 'name, price, capacity are required' }, { status: 422 })
  }

  const result = await createTier(eventId, { name, price, capacity, sort_order })
  if (!result.ok) return NextResponse.json({ error: 'Failed to create tier' }, { status: 500 })

  if (tables) {
    const set = await setTierTables(result.id, tables.labels, tables.guestsPerTable)
    if (!set.ok) {
      // Don't leave a table Tier behind without its Tables: nothing can have been sold yet.
      const removed = await deleteTier(result.id)
      if (!removed.ok) console.error('[tiers] could not remove tier after its Tables failed:', result.id, removed.reason)
      if (set.reason === 'failed') return NextResponse.json({ error: 'Failed to create tier' }, { status: 500 })
      return NextResponse.json({ error: tablesRefusalMessage(set) }, { status: 422 })
    }
  }

  return NextResponse.json({ ok: true }, { status: 201 })
}
