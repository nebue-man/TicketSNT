# SNT Tickets

Ticket reservations for SNT Entertainment events, and checking those tickets at the venue gate.

## Language

### Tickets

**Reservation**:
One buyer's booking of one or more tickets for one event, identified by a Reservation ID (`RES-XXXXXX`) that its QR encodes. The whole group is expected to arrive together.
_Avoid_: Booking, order, ticket (when meaning the whole group)

**Table**:
The venue table sold as one ticket of certain Tiers (such as VIP): one such ticket is one whole Table for the buyer's party, priced per Table, admitting up to that Tier's Guests per Table (e.g. 8). It counts as one ticket toward the event's max tickets per **Reservation**. Staff type its table number on the booking form (optional, any letters, digits and symbols, e.g. 12 or VIP-3); nothing is given out automatically (ADR-0008). Strangers never share a Table, and the rest of a **Reservation** (e.g. its General tickets, which are standing) doesn't sit at it. Shown as typed on the ticket card, the **Buyers list**, the **Guest list** and the **Scan outcome**, as "Table 12".
_Avoid_: Seat, booth, section

### Gate

**Scan**:
One reading of a ticket QR (or a typed Reservation ID) by gate staff at an event's gate.
_Avoid_: Check, read, lookup

**Admission**:
The moment a **Reservation** is let in, admitting every ticket in it at once: its first successful **Scan**, or the **Door sale** itself.
_Avoid_: Check-in, redeem, entry

**Door sale**:
A **Reservation** sold at the venue box office during **Doors**; the sale is its **Admission**. Sales made while offline are recorded on paper and entered later, already admitted, at the time written down.
_Avoid_: Walk-up, box office ticket

**Re-scan**:
Any **Scan** of a **Reservation** that already has an **Admission**; shown with the time of the original Admission.
_Avoid_: Duplicate, double scan

**Scan outcome**:
What the gate screen shows after a **Scan**: Admitted, Already scanned (a **Re-scan**), Not admitted with a reason, or **Not checked**. Admitted and Already scanned name the buyer; an online **Scan** also shows the buyer's phone and email, so gate staff can reach them. An **Offline scan** shows the name only, since the **Gate list** holds no contact details.
_Avoid_: QR result, scan result

**Not checked**:
The **Scan outcome** when nothing was decided about a **Scan**: it never reached the server, or the server couldn't decide, and the **Gate phone** isn't in offline mode. The guest is neither admitted nor turned away.
_Avoid_: Network error, failed scan

**Gate phone**:
A phone used by gate staff to **Scan** tickets for one event; plan one per 400 guests plus spares.
_Avoid_: Scanner, device, gate device

**Gate list**:
The snapshot of an event's **Reservations** and **Admissions** that gate staff download to a **Gate phone** before **Doors**. It's used for scanning in offline mode and to show the **Guest list**.
_Avoid_: Offline list, cache, ticket list

**Guest list**:
The gate screen showing which of an event's **Reservations** are admitted and which aren't yet, built from the **Gate list** plus the phone's own **Offline scans**. Online, it refreshes the Gate list first. It's view-only: it can't admit anyone.
_Avoid_: Check-in list, attendance

**Buyers list**:
The admin's Reservations page for an event: every **Reservation**, tabbed into not yet admitted, admitted and voided, with counts and search. It refreshes itself every 10 seconds. A voided Reservation counts as voided even if it was admitted first. It misses **Offline scans** until the **Gate phone** switches back online.
_Avoid_: Attendance list, check-in list

**Buyers sheet**:
The admin's Excel download of an event's active **Reservations**, from the **Buyers list** (ADR-0010). A Summary tab gives each Tier's bookings, tickets, guests and admitted guests; then one tab per Tier, in Tiers-page order, lists one row per Reservation per Tier, by buyer name. A Reservation with tickets of several Tiers appears on each of their tabs, showing its other Tiers. Voided Reservations are left out. Like the Buyers list, it misses **Offline scans** not yet uploaded. Admin only, since it holds buyers' contact details and NICs; it works for **Deleted** events too.
_Avoid_: Guest list (that's the gate screen), export, report

**Offline scan**:
A **Scan** decided on the **Gate phone** from its **Gate list**, made while staff have switched the phone to offline mode; it reaches the server only when staff switch the phone back online.
_Avoid_: Local scan, cached scan

**Double entry**:
An **Offline scan** that admitted a **Reservation** which another **Gate phone** had already admitted.
_Avoid_: Conflict, duplicate

**Door count**:
The number of guests admitted so far for an event, counting every ticket in each admitted **Reservation**, and each **Table** as its Guests per Table. A **Gate phone** in offline mode shows only an approximate Door count: what its **Gate list** knew plus its own **Offline scans**, so it misses other Gate phones' **Offline scans**.
_Avoid_: Attendance, check-in count

### Events

**Flyer**:
An event's promotional artwork, the same image SNT posts on its website and social media, shown wherever staff or buyers pick or view the event. An event without one, or whose Flyer can't be loaded, shows the SNT mark in its place.
_Avoid_: Cover image, poster, event photo, banner

### Event lifecycle

**Published**:
An event staff can see and take **Reservations** for. Every event is Published from the moment it's created; there is no unpublished stage.
_Avoid_: Live, open, draft

**Closed**:
An older event whose **Sales window** the admin ended, back when events could be closed: no new **Reservations**, while its existing Reservations and **Admissions** are kept. No event can be newly Closed; the ones already Closed stay so, and can be **Deleted** like any other. Saving an edit never changes an event's status, so it can't reopen a Closed event.
_Avoid_: Ended, finished, cancelled

**Deleted**:
An event the admin has removed from the events list, after confirming: it's no longer on sale and its gate is shut, but all its Reservations, **Scans** and **Door count** are kept. Nothing is ever erased, even for an event with no Reservations. Deleted events are listed apart, and restoring one brings it back exactly as it was before (**Published**, or **Closed** if it was).
_Avoid_: Archived, hidden, erased

**Sales window**:
The period during which a **Reservation** can be made for an event: from the moment it's created until it's **Deleted** (or, for older events, **Closed**). Nothing ends it automatically: sales stop in practice once the event is over. The system must be fully online throughout it.
_Avoid_: Booking period, on-sale

**Doors**:
The period on show night when **Gate phones** are scanning guests in.
_Avoid_: Check-in, entry window
