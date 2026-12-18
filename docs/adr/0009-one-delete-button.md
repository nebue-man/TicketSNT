# ADR-0009 — One Delete button that hides and keeps

**Date:** 2026-12-18  
**Status:** Accepted. Replaces Close, Archive and the old Delete (migrations 0011 and 0012).

The event edit page had three buttons: Close (stop sales for good), Archive (hide an ended event) and Delete (erase an event made by mistake, only with no Reservations). The admin found the choice too complicated. They also want every piece of data the system collects to stay.

## Decision

- **One button, "Delete event"**, only on the edit page, after a confirm box. A Deleted event leaves the events list, stops selling, and its gate and booking pages show "not found". Its Reservations, Scans and Door count are all kept.
- **Delete never erases anything**, even for an event with no Reservations.
- **Close is removed.** Nothing stops sales automatically; they stop in practice once the event is over. Events that are already Closed stay Closed and can be Deleted.
- **Deleted replaces Archived** in the UI and GLOSSARY.md. The Events list has a "Show deleted (N)" link, and each Deleted event there has a **Restore** button. The edit page of a Deleted event offers Restore in place of Delete.
- **Restore brings the event back exactly as it was** (Published, or Closed). Migration 0017 adds `events.status_before_delete` to remember it. An event archived before 0017 has none remembered, so it comes back Closed, as before.

## Consequences

- The database still stores a Deleted event's status as `'archived'`. Renaming the enum value would make the running app's `'archived'` checks miss Deleted events until the new version is deployed, so for a while their booking pages would reopen. The app labels the value "Deleted".
- `admin_delete_event` keeps its name but now hides the event. `admin_close_event` and `admin_archive_event` are dropped.
- 0017 must run **before** the app is deployed. Otherwise the new Delete button would call the old `admin_delete_event`, which erases an event that has no Reservations.
- An event made by mistake stays in the database, listed under Deleted events.
