// The admin's live buyers list for one event: tabs by Admission, counts, and
// search. Pure — no storage, no network.

export const BUYER_TABS = ['all', 'not_yet', 'admitted', 'voided'] as const
export type BuyerTab = (typeof BUYER_TABS)[number]

export interface BuyerLike {
  id: string
  buyer_name: string
  nic: string | null
  status: string
  admitted: boolean
  items: { quantity: number }[]
}

export type BuyerCounts = Record<BuyerTab, { reservations: number; tickets: number }>

export function toBuyerTab(value: string | undefined): BuyerTab {
  return (BUYER_TABS as readonly string[]).includes(value ?? '') ? value as BuyerTab : 'all'
}

/** A voided Reservation is Voided even if it was admitted first. */
function tabOf(b: BuyerLike): Exclude<BuyerTab, 'all'> {
  if (b.status === 'void') return 'voided'
  return b.admitted ? 'admitted' : 'not_yet'
}

/** Keeps the given order (newest first). The counts are event totals, whatever the search. */
export function buyersList<T extends BuyerLike>(buyers: readonly T[], tab: BuyerTab, query: string): { rows: T[]; counts: BuyerCounts } {
  const counts: BuyerCounts = {
    all: { reservations: 0, tickets: 0 },
    not_yet: { reservations: 0, tickets: 0 },
    admitted: { reservations: 0, tickets: 0 },
    voided: { reservations: 0, tickets: 0 },
  }
  for (const b of buyers) {
    const tickets = b.items.reduce((n, i) => n + i.quantity, 0)
    for (const t of ['all', tabOf(b)] as const) {
      counts[t].reservations++
      counts[t].tickets += tickets
    }
  }

  const q = query.trim().toLowerCase()
  const rows = buyers.filter(b =>
    (tab === 'all' || tabOf(b) === tab) &&
    (!q || b.buyer_name.toLowerCase().includes(q) || b.id.toLowerCase().includes(q) || (b.nic ?? '').toLowerCase().includes(q)))

  return { rows, counts }
}
