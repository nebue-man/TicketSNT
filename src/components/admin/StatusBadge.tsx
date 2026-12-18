import type { EventStatus } from '@/types/database'

// There is no draft stage (see GLOSSARY.md). An event left as draft in the
// database still sells like a Published one, so it is shown as Published.
const SHOWN_AS: Record<EventStatus, Exclude<EventStatus, 'draft'>> = {
  published: 'published',
  draft: 'published',
  closed: 'closed',
  archived: 'archived',
}

const LABELS: Record<Exclude<EventStatus, 'draft'>, string> = {
  published: 'Published',
  closed: 'Closed',
  archived: 'Deleted', // the database's name for a Deleted event (ADR-0009)
}

export function StatusBadge({ status }: { status: EventStatus }) {
  const shown = SHOWN_AS[status]
  return <span className="badge" data-status={shown}>{LABELS[shown]}</span>
}
