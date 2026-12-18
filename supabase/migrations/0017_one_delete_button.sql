-- 0017: One Delete button (ADR-0009).
--
-- Delete now hides an event and keeps everything: it's no longer on sale and
-- its gate is shut, but its Reservations, Scans and Door count stay. Nothing is
-- ever erased, even for an event with no Reservations. Restore brings it back
-- exactly as it was before (Published, or Closed if it was).
--
-- The status value stays 'archived' in the database; the app and GLOSSARY.md
-- call it Deleted. Renaming the enum value would break the running app's
-- checks for 'archived' until the new version is deployed.
--
-- Close and Archive are gone: admin_close_event and admin_archive_event are
-- dropped. Events already Closed stay Closed.
--
-- Run BEFORE merging the PR: until then the deployed app's Delete would still
-- erase an event with no Reservations. In between, the old app's Close and
-- Archive buttons answer "Something went wrong" and its Delete already hides.
-- Safe to run more than once. Run in the Supabase SQL editor.

-- The status an event had when it was deleted, so Restore can bring it back.
-- NULL for an event that isn't deleted, and for one archived before 0017
-- (Restore then gives Closed, as it did before).
ALTER TABLE events ADD COLUMN IF NOT EXISTS status_before_delete event_status;

CREATE OR REPLACE FUNCTION admin_delete_event(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_status event_status;
BEGIN
  SELECT status INTO v_status FROM events WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  -- Deleting twice keeps the status remembered the first time.
  IF v_status = 'archived' THEN RETURN 'ok'; END IF;
  UPDATE events SET status = 'archived', status_before_delete = v_status WHERE id = p_id;
  RETURN 'ok';
END;
$$;

CREATE OR REPLACE FUNCTION admin_restore_event(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_status event_status;
BEGIN
  SELECT status INTO v_status FROM events WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_status <> 'archived' THEN RETURN 'not_deleted'; END IF;
  UPDATE events
     SET status = COALESCE(status_before_delete, 'closed'), status_before_delete = NULL
   WHERE id = p_id;
  RETURN 'ok';
END;
$$;

DROP FUNCTION IF EXISTS admin_close_event(uuid);
DROP FUNCTION IF EXISTS admin_archive_event(uuid);

REVOKE EXECUTE ON FUNCTION admin_delete_event(uuid)  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION admin_restore_event(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_delete_event(uuid)  TO service_role;
GRANT  EXECUTE ON FUNCTION admin_restore_event(uuid) TO service_role;
