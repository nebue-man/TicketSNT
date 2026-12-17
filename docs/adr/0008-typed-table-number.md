# ADR-0008 — Staff type the table number

**Date:** 2026-12-17  
**Status:** Accepted. Replaces the Table list and automatic assignment of ADR-0007; the rest of ADR-0007 stands.

ADR-0007 had the admin list a table Tier's Tables (A1–A10) and gave each Table ticket the first free one. SNT's staff seat parties themselves and want to write down the table they chose, in whatever form the venue uses (`12`, `VIP-3`, `A1 & A2`).

## Decision

- When a booking includes a table Tier, the booking form shows an optional **Table number** field: any letters, digits and symbols, up to 40 characters, trimmed. Nothing is given out automatically.
- It's stored on the Reservation's table-Tier ticket line (`reservation_items.table_number`), so `create_reservation` and `create_door_sale` keep their arguments. Standing Tiers never keep one.
- It's shown exactly as typed wherever the Table was shown: the ticket card, the **Buyers list**, the **Guest list**, and the **Scan outcome** (online and offline).
- A table Tier's capacity is set by the admin like any Tier's ("Tables to sell"). **Guests per Table** stays, and still counts in the Door count. A Tier can't be switched to or from tables once any Reservation includes it.
- Voiding still gives a Reservation's table tickets back to the Tier.

## Consequences

- The app no longer stops two Reservations having the same table number; staff are trusted to seat parties.
- One field per booking: a booking of 2 Tables carries one text for both (e.g. `A1, A2`).
- Reservations made under ADR-0007 keep the Tables they were given. `venue_tables`, `reservation_tables`, `admin_set_tier_tables` and `admin_get_tier_tables` stay in the database, unused by the app.
