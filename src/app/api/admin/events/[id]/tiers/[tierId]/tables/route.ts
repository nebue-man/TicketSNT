import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { setTierGuests } from '@/lib/data/admin/tiers'
import { readGuestsBody, guestsRefusalMessage } from '@/lib/admin/table-messages'

/** Makes a Tier come with a table, or not: { guestsPerTable: number | null } (ADR-0008). */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ tierId: string }> }) {
  await requireAuth('admin')
  const { tierId } = await params
  const read = readGuestsBody(await req.json() as Record<string, unknown>)
  if (!read.given) return NextResponse.json({ error: 'guestsPerTable is required' }, { status: 422 })
  if ('error' in read) return NextResponse.json({ error: read.error }, { status: 422 })

  const result = await setTierGuests(tierId, read.guestsPerTable)
  if (result.ok) return NextResponse.json({ ok: true })
  if (result.reason === 'failed') return NextResponse.json({ error: 'Saving the table setting failed. Please try again.' }, { status: 500 })
  const status = result.reason === 'not_found' ? 404 : result.reason === 'has_bookings' ? 409 : 422
  return NextResponse.json({ error: guestsRefusalMessage(result) }, { status })
}
