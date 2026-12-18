import Link from 'next/link'
import { getAllEvents } from '@/lib/data/admin/events'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { Flyer } from '@/components/Flyer'
import { RestoreEventButton } from '@/components/admin/RestoreEventButton'

export default async function AdminEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const showDeleted = (await searchParams).deleted === '1'
  const allEvents = await getAllEvents()
  // 'archived' is the database's name for a Deleted event (ADR-0009).
  const deletedCount = allEvents.filter(e => e.status === 'archived').length
  const events = allEvents.filter(e => (e.status === 'archived') === showDeleted)

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="h1">{showDeleted ? 'Deleted events' : 'Events'}</h1>
          {(showDeleted || deletedCount > 0) && (
            <Link href={showDeleted ? '/admin/events' : '/admin/events?deleted=1'} className="navlink mt-1">
              {showDeleted ? '← Back to events' : `Show deleted (${deletedCount})`}
            </Link>
          )}
        </div>
        <Link href="/admin/events/new" className="btn btn-primary">New event</Link>
      </div>

      {events.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="h3">{showDeleted ? 'No deleted events.' : 'No events yet.'}</p>
          {!showDeleted && (
            <p className="meta mt-1">Create your first event, then add its ticket tiers.</p>
          )}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {events.map(event => {
            const date = new Date(event.date_time).toLocaleDateString('en-LK', {
              weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
              timeZone: 'Asia/Colombo',
            })
            return (
              <li key={event.id} className="card flex flex-wrap items-center justify-between gap-4 px-6 py-5">
                <div className="flex flex-1 min-w-[220px] items-center gap-4">
                  <div className="w-16 aspect-[4/5] shrink-0 overflow-hidden rounded-lg">
                    <Flyer url={event.cover_image_url} eventName={event.name} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                      <StatusBadge status={event.status} />
                      <span className="meta">{date}</span>
                    </div>
                    <p className="h3 truncate">{event.name}</p>
                    <p className="meta">{event.venue}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                  {showDeleted
                    ? <RestoreEventButton id={event.id} name={event.name} />
                    : <Link href={`/admin/events/${event.id}/edit`} className="btn btn-secondary btn-sm">Edit</Link>}
                  <Link href={`/admin/events/${event.id}`} className="btn btn-secondary btn-sm">Open dashboard</Link>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
