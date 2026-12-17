# ADR-0007 — A Table is one ticket, counted as its guests

**Date:** 2026-12-16  
**Status:** Accepted. The Table list and automatic assignment are replaced by ADR-0008 (staff type the table number).

SNT sells VIP (and similar) Tiers with a venue **Table**, and gate staff need to see which Table a guest's party goes to. We had to decide what one ticket of such a Tier *is*. The options were: one seat (Tables filled by seats, or one Table per Reservation however many seats it holds), or one whole Table.

## Decision

**One ticket of a table Tier is one whole Table**, priced per Table, for the buyer's party.

- The admin lists the Tier's Tables in order (e.g. `A1, A2 … A10`) and sets **Guests per Table**. The Tier's capacity *is* the number of Tables listed and can't be set separately, so tickets and Tables can never disagree.
- Each Table ticket is given the first free Table in the listed order when the Reservation is made (online, at the counter, or a Door sale). Nobody picks one. A voided Reservation frees its Tables. A Table that's taken can't be removed or renamed.
- Labels are unique within an event, so two Tiers never send two parties to "Table A1".
- A Table counts as **1 ticket** toward the event's max tickets per Reservation (default now 8 for new events).
- The **Door count** counts an admitted Table as its **Guests per Table**, not as 1.

Standing tickets (e.g. General) in the same Reservation never get a Table.

## Why

- **Whole Tables, not seats:** SNT doesn't seat strangers together, and prices VIP per Table. Seat-filling would need a seats-per-table count, would need to keep a party from being split across Tables, and would sell VIP "seats" that are really whole Tables.
- **Capacity from the list:** if the capacity is "tickets" and the Tables are a separate list, a buyer could pay for VIP after every Table is gone. Deriving one from the other removes that case.
- **Counting guests in the Door count:** counting a Table as 1 would undercount a full VIP Table of 8 by 7. Counting Guests per Table overcounts a smaller party instead. That's the safer error if the Door count is used against the venue's limit, and it needs no head count at the gate.

## Consequences

- "Tickets sold" and "tickets admitted" on the dashboard count a Table as its Guests per Table, so they're really *guests*. A Table Tier's own sold/capacity figures stay in Tables.
- Voiding a Reservation gives its Table tickets back to the Tier, so the freed Table can be sold again. Standing tickets still aren't given back when voided, as before.
- No moving a party to another Table in this version: void and re-reserve.
- Offline paper Door sales get their Table only when they're entered later, which may not match where the party sat.
- Changing to seats later means a data migration of every Table Reservation, which is why this is written down.
