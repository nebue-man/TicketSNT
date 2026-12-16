import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { setTierTables } from '@/lib/data/admin/tiers'
import { readTablesBody, tablesRefusalMessage } from '@/lib/admin/table-messages'

/** Sets a Tier's Tables and Guests per Table: { tables: ["A1", …] | null, guestsPerTable } (ADR-0007). */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ tierId: string }> }) {
  await requireAuth('admin')
  const { tierId } = await params
  const read = readTablesBody(await req.json() as Record<string, unknown>)
  if (!read.given) return NextResponse.json({ error: 'tables is required' }, { status: 422 })
  if ('error' in read) return NextResponse.json({ error: read.error }, { status: 422 })

  const result = await setTierTables(tierId, read.labels, read.guestsPerTable)
  if (result.ok) return NextResponse.json({ ok: true })
  if (result.reason === 'failed') return NextResponse.json({ error: 'Saving the tables failed. Please try again.' }, { status: 500 })
  const status = result.reason === 'not_found' ? 404 : result.reason === 'taken' || result.reason === 'has_bookings' ? 409 : 422
  return NextResponse.json({ error: tablesRefusalMessage(result) }, { status })
}
