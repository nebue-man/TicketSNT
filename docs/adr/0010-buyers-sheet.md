# ADR-0010 — Buyers sheet: an Excel download, one tab per Tier

**Date:** 2026-12-18  
**Status:** Accepted.

The admin wants to download an event's list of guests as an Excel file, sorted by ticket Tier, to work with it away from the app.

## Decision

- A **Download Excel** button on the event's **Buyers list** gives the **Buyers sheet**, a real `.xlsx` named after the event and its date (`New-Year-Show-buyers-2026-12-31.xlsx`). Admin only, since it holds phone numbers, emails and NICs. It works for Published, Closed and Deleted events.
- **Active Reservations only**; voided ones stay on the Buyers list.
- **A Summary tab first**: the event, the download time, a note that unuploaded **Offline scans** are missing, and per Tier the bookings, tickets, guests and admitted guests. The total counts a Reservation with several Tiers as one booking.
- **Then one tab per Tier** in Tiers-page order, even a Tier with no bookings ("No bookings"). Tab names are cut to Excel's 31 characters, `[ ] : * ? / \` become `-`, and repeats get " (2)".
- **One row per Reservation per Tier**, by buyer name A–Z: Reservation ID, Buyer name, Phone, Email, NIC, Tickets, Guests (a Table counts as its Guests per Table), Table number, Other tiers in booking, Admitted (Sri Lanka time), Door sale, Booked at. A bold Total row ends each tab, outside the filter. The header is bold and frozen, with filter buttons.
- Bookings for a Tier that no longer exists go on a last **Removed tier** tab, so nobody is left off.
- Migration 0018 adds `admin_get_buyers_sheet`, which reads all of it in one call (service_role only).

## Consequences

- The `.xlsx` is written by our own small writer (`src/lib/xlsx/write-xlsx.ts`) with `fflate` for the zip. `exceljs` was tried, but it pulls in packages with open security advisories (`unzipper`, `glob`), mostly for reading files, which we never do. The writer only knows text, whole numbers, bold and frozen or filtered headers, which is all this sheet needs.
- Phone numbers and NICs are stored as text, so Excel keeps their leading zeros.
- Times are written as text (`2026-12-31 19:30`), not Excel dates, so they look the same on any computer. They sort correctly as text.
- The sheet is built on request from live data; nothing is stored.
