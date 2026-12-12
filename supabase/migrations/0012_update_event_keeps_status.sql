-- 0012: an edit save never changes an event's status.
--
-- updateEvent reads the event, then writes every field back. When it wrote
-- status too, a save that overlapped a Close or Archive put the old status
-- back and reopened the event. Only Close, Archive and Restore change status
-- now (see GLOSSARY.md).
--
-- The signature is unchanged and p_status is ignored, so this can be run before
-- or after the app deploy without breaking saves. A later migration drops it.

CREATE OR REPLACE FUNCTION admin_update_event(
  p_id                 uuid,
  p_name               text,
  p_date_time          timestamptz,
  p_venue              text,
  p_description        text,
  p_cover_image_url    text,
  p_max_per_reservation int,
  p_gate_pin           text,
  p_status             event_status
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE events SET
    name                 = p_name,
    date_time            = p_date_time,
    venue                = p_venue,
    description          = p_description,
    cover_image_url      = p_cover_image_url,
    max_per_reservation  = p_max_per_reservation,
    gate_pin             = p_gate_pin
  WHERE id = p_id;
END;
$$;

-- Close now refuses an archived event instead of quietly bringing it back as
-- closed. Like Archive and Restore (0011) it locks the row and answers 'ok' or
-- a reason. The return type changes, so the function is dropped and recreated.
-- The app before this change ignores Close's answer, so run this migration
-- before deploying the app that reads it.

DROP FUNCTION admin_close_event(uuid);

CREATE FUNCTION admin_close_event(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_status event_status;
BEGIN
  SELECT status INTO v_status FROM events WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_status = 'archived' THEN RETURN 'archived'; END IF;
  UPDATE events SET status = 'closed' WHERE id = p_id;
  RETURN 'ok';
END;
$$;

REVOKE EXECUTE ON FUNCTION admin_close_event(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_close_event(uuid) TO service_role;
