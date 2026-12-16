-- 0015: The Scan outcome shows the buyer's phone and email (online Scans only).
--
-- Gate staff see the buyer's phone and email with an online Admitted or
-- Already scanned outcome, so they can reach the buyer. The offline Gate list
-- still holds no email, phone or NIC (ADR-0004).
--
-- Safe to run before or after deploying the app: the app shows the name only
-- until this runs. Safe to run more than once. Run in the Supabase SQL editor.

-- As 0014, with the buyer's phone and email.
CREATE OR REPLACE FUNCTION scan_reservation(
  p_reservation_id text,
  p_event_id       uuid,
  p_gate_pin       text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event       record;
  v_reservation record;
  v_items       jsonb;
  v_rows        int;
  v_scanned_at  timestamptz;
BEGIN
  SELECT id, gate_pin INTO v_event FROM events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('code', 'not_found');
  END IF;
  IF v_event.gate_pin != p_gate_pin THEN
    RETURN jsonb_build_object('code', 'invalid_pin');
  END IF;

  SELECT id, event_id, buyer_name, buyer_email, buyer_phone, status INTO v_reservation
    FROM reservations WHERE id = p_reservation_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('code', 'not_found');
  END IF;
  IF v_reservation.event_id != p_event_id THEN
    RETURN jsonb_build_object('code', 'wrong_event');
  END IF;
  IF v_reservation.status = 'void' THEN
    RETURN jsonb_build_object('code', 'voided');
  END IF;

  v_items := reservation_items_json(p_reservation_id);

  -- Atomic check-and-insert: ON CONFLICT fires if already admitted.
  INSERT INTO scan_logs (reservation_id, confirmed)
  VALUES (p_reservation_id, true)
  ON CONFLICT (reservation_id) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 0 THEN
    SELECT scanned_at INTO v_scanned_at FROM scan_logs WHERE reservation_id = p_reservation_id;
    RETURN jsonb_build_object(
      'code',           'already_scanned',
      'reservation_id', v_reservation.id,
      'buyer_name',     v_reservation.buyer_name,
      'buyer_email',    v_reservation.buyer_email,
      'buyer_phone',    v_reservation.buyer_phone,
      'items',          v_items,
      'scanned_at',     v_scanned_at
    );
  END IF;

  RETURN jsonb_build_object(
    'code',           'admitted',
    'reservation_id', v_reservation.id,
    'buyer_name',     v_reservation.buyer_name,
    'buyer_email',    v_reservation.buyer_email,
    'buyer_phone',    v_reservation.buyer_phone,
    'items',          v_items
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION scan_reservation(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION scan_reservation(text, uuid, text) TO service_role;
