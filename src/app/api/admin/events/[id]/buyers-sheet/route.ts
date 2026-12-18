import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { getAdminEvent } from '@/lib/data/admin/events'
import { getBuyersSheetData } from '@/lib/data/admin/reservations'
import { buyersSheet, buyersSheetFileName } from '@/lib/admin/buyers-sheet'
import { writeXlsx } from '@/lib/xlsx/write-xlsx'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/**
 * The Buyers sheet as an .xlsx download (ADR-0010). Admin only: it holds
 * buyers' phone numbers, emails and NICs. Works for Deleted events too.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await requireAuth('admin')
  const { id } = await params
  try {
    const [event, data] = await Promise.all([getAdminEvent(id), getBuyersSheetData(id)])
    if (!event) return NextResponse.json({ error: 'Event not found' }, { status: 404 })
    const file = writeXlsx(buyersSheet(event, data, new Date()))
    const name = buyersSheetFileName(event)
    const asciiName = name.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_')
    return new NextResponse(Buffer.from(file), {
      headers: {
        'Content-Type': XLSX_TYPE,
        'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[buyers-sheet]', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
