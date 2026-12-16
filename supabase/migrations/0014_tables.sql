-- 0014: Tables (GLOSSARY.md: Table; ADR-0007).
--
-- One ticket of a table Tier is one whole Table, given automatically when the
-- Reservation is made: the first free one in the order the admin listed them.
-- A voided Reservation frees its Tables. The Door count counts an admitted
-- Table as its Guests per Table.
--
-- Run AFTER 0013, and before deploying the app that uses it. Safe to run more
-- than once. Run in the Supabase SQL editor.

-- New events allow 8 tickets per Reservation unless the admin says otherwise.
ALTER TABLE events ALTER COLUMN max_per_reservation SET DEFAULT 8;

-- A Tier with Guests per Table is a table Tier; NULL means standing tickets.
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS guests_per_table int;
ALTER TABLE ticket_types DROP CONSTRAINT IF EXISTS ticket_types_guests_per_table_check;
ALTER TABLE ticket_types ADD CONSTRAINT ticket_types_guests_per_table_check
  CHECK (guests_per_table IS NULL OR guests_per_table > 0);

-- A table Tier's Tables, in the order they're given out. Labels are stored in
-- capitals and are unique within the event, so no two Tiers share a Table.
CREATE TABLE IF NOT EXISTS venue_tables (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id       uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  ticket_type_id uuid NOT NULL REFERENCES ticket_types(id) ON DELETE CASCADE,
  label          text NOT NULL,
  sort_order     int  NOT NULL,
  UNIQUE (event_id, label)
);
CREATE INDEX IF NOT EXISTS idx_venue_tables_ticket_type_id ON venue_tables(ticket_type_id);

-- Which Reservation holds which Table. The label is copied so a voided
-- Reservation keeps a record of the Table it had, even after the admin removes it.
CREATE TABLE IF NOT EXISTS reservation_tables (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id text NOT NULL REFERENCES reservations(id),
  ticket_type_id uuid NOT NULL REFERENCES ticket_types(id),
  table_id       uuid REFERENCES venue_tables(id) ON DELETE SET NULL,
  label          text NOT NULL,
  assigned_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  released_at    timestamptz
);
CREATE INDEX IF NOT EXISTS idx_reservation_tables_reservation_id ON reservation_tables(reservation_id);
-- A Table has at most one holder at a time.
CREATE UNIQUE INDEX IF NOT EXISTS reservation_tables_one_holder
  ON reservation_tables(table_id) WHERE released_at IS NULL;

ALTER TABLE venue_tables       ENABLE ROW LEVEL SECURITY;
ALTER TABLE reservation_tables ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON venue_tables, reservation_tables FROM anon, authenticated;

-- ── Admin: a Tier's Tables ───────────────────────────────────────────────────
-- Sets the Tables of a Tier, in order, and its Guests per Table. Its capacity
-- becomes the number of Tables. p_labels NULL or [] turns Tables off.
-- Answers 'ok', or why not: 'not_found', 'invalid_guests', 'has_bookings'
-- (standing tickets already sold), 'invalid:<label>', 'duplicate:<label>',
-- 'other_tier:<label>' (another Tier of the event has it), 'taken:<label>'
-- (it's held by a Reservation, so it can't be removed or renamed).
CREATE OR REPLACE FUNCTION admin_set_tier_tables(p_tier_id uuid, p_labels jsonb, p_guests_per_table int)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_tier   record;
  v_labels text[] := '{}';
  v_raw    text;
  v_label  text;
  v_taken  text;
  i        int;
BEGIN
  SELECT * INTO v_tier FROM ticket_types WHERE id = p_tier_id;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  -- One save of an event's Tables at a time, so two Tiers can't both pass the
  -- other_tier check for the same label. Then the Tier itself.
  PERFORM 1 FROM events WHERE id = v_tier.event_id FOR UPDATE;
  SELECT * INTO v_tier FROM ticket_types WHERE id = p_tier_id FOR UPDATE;

  IF p_labels IS NOT NULL AND jsonb_typeof(p_labels) = 'array' THEN
    FOR v_raw IN SELECT jsonb_array_elements_text(p_labels) LOOP
      v_label := upper(btrim(v_raw));
      IF v_label !~ '^[A-Z0-9][A-Z0-9 -]{0,9}$' THEN RETURN 'invalid:' || v_raw; END IF;
      IF v_label = ANY (v_labels) THEN RETURN 'duplicate:' || v_label; END IF;
      v_labels := v_labels || v_label;
    END LOOP;
  END IF;

  -- A Table held by a Reservation must stay in the list.
  SELECT vt.label INTO v_taken
    FROM venue_tables vt
    JOIN reservation_tables rt ON rt.table_id = vt.id AND rt.released_at IS NULL
   WHERE vt.ticket_type_id = p_tier_id AND NOT (vt.label = ANY (v_labels))
   ORDER BY vt.sort_order LIMIT 1;
  IF FOUND THEN RETURN 'taken:' || v_taken; END IF;

  IF cardinality(v_labels) = 0 THEN
    DELETE FROM venue_tables WHERE ticket_type_id = p_tier_id;
    UPDATE ticket_types SET guests_per_table = NULL WHERE id = p_tier_id;
    RETURN 'ok';
  END IF;

  IF p_guests_per_table IS NULL OR p_guests_per_table < 1 THEN RETURN 'invalid_guests'; END IF;
  IF v_tier.guests_per_table IS NULL AND v_tier.sold > 0 THEN RETURN 'has_bookings'; END IF;

  SELECT vt.label INTO v_taken
    FROM venue_tables vt
   WHERE vt.event_id = v_tier.event_id AND vt.ticket_type_id <> p_tier_id AND vt.label = ANY (v_labels)
   LIMIT 1;
  IF FOUND THEN RETURN 'other_tier:' || v_taken; END IF;

  DELETE FROM venue_tables WHERE ticket_type_id = p_tier_id AND NOT (label = ANY (v_labels));
  FOR i IN 1 .. cardinality(v_labels) LOOP
    INSERT INTO venue_tables (event_id, ticket_type_id, label, sort_order)
    VALUES (v_tier.event_id, p_tier_id, v_labels[i], i)
    ON CONFLICT (event_id, label) DO UPDATE SET sort_order = EXCLUDED.sort_order;
  END LOOP;

  UPDATE ticket_types
     SET guests_per_table = p_guests_per_table, capacity = cardinality(v_labels)
   WHERE id = p_tier_id;
  RETURN 'ok';
END;
$$;

-- As 0006, except a table Tier's capacity stays the number of its Tables.
CREATE OR REPLACE FUNCTION admin_update_tier(
  p_id       uuid,
  p_name     text,
  p_price    numeric,
  p_capacity int
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_sold int; v_guests int;
BEGIN
  SELECT sold, guests_per_table INTO v_sold, v_guests FROM ticket_types WHERE id = p_id;
  IF v_guests IS NOT NULL THEN
    UPDATE ticket_types SET name = p_name, price = p_price WHERE id = p_id;
    RETURN 'ok';
  END IF;
  IF p_capacity < v_sold THEN
    RETURN 'capacity_too_low:' || v_sold::text;
  END IF;
  UPDATE ticket_types SET name = p_name, price = p_price, capacity = p_capacity WHERE id = p_id;
  RETURN 'ok';
END;
$$;

-- ── Reservations take their Tables ───────────────────────────────────────────
-- As 0004, plus: each ticket of a table Tier takes the first free Table. The
-- Tier's row is locked first, so two Reservations can't take the same Table.
CREATE OR REPLACE FUNCTION create_reservation(
  p_id          text,
  p_event_id    uuid,
  p_buyer_name  text,
  p_buyer_email text,
  p_buyer_phone text,
  p_buyer_nic   text,
  p_items       jsonb
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item     jsonb;
  v_type_id  uuid;
  v_quantity int;
  v_capacity int;
  v_sold     int;
  v_guests   int;
  v_table    record;
  i          int;
BEGIN
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_type_id  := (v_item->>'ticket_type_id')::uuid;
    v_quantity := (v_item->>'quantity')::int;

    SELECT capacity, sold
      INTO v_capacity, v_sold
      FROM ticket_types
     WHERE id = v_type_id
       AND event_id = p_event_id
       FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'ticket_type_not_found:%', v_type_id;
    END IF;

    IF v_sold + v_quantity > v_capacity THEN
      RAISE EXCEPTION 'capacity_exceeded:%', v_type_id;
    END IF;
  END LOOP;

  INSERT INTO reservations (id, event_id, buyer_name, buyer_email, buyer_phone, nic, status)
  VALUES (p_id, p_event_id, p_buyer_name, p_buyer_email, p_buyer_phone, p_buyer_nic, 'active');

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_type_id  := (v_item->>'ticket_type_id')::uuid;
    v_quantity := (v_item->>'quantity')::int;

    INSERT INTO reservation_items (reservation_id, ticket_type_id, quantity)
    VALUES (p_id, v_type_id, v_quantity);

    UPDATE ticket_types
       SET sold = sold + v_quantity
     WHERE id = v_type_id
    RETURNING guests_per_table INTO v_guests;

    IF v_guests IS NOT NULL THEN
      FOR i IN 1 .. v_quantity LOOP
        SELECT vt.id, vt.label INTO v_table
          FROM venue_tables vt
         WHERE vt.ticket_type_id = v_type_id
           AND NOT EXISTS (SELECT 1 FROM reservation_tables rt
                            WHERE rt.table_id = vt.id AND rt.released_at IS NULL)
         ORDER BY vt.sort_order
         LIMIT 1;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'capacity_exceeded:%', v_type_id;
        END IF;
        INSERT INTO reservation_tables (reservation_id, ticket_type_id, table_id, label)
        VALUES (p_id, v_type_id, v_table.id, v_table.label);
      END LOOP;
    END IF;
  END LOOP;

  RETURN p_id;
END;
$$;

-- Voiding a Reservation frees its Tables, so the next buyer can have them; the
-- Reservation keeps the record of which Tables it had. (Standing tickets are
-- not given back, as before.)
CREATE OR REPLACE FUNCTION admin_void_reservation(p_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_freed record;
BEGIN
  UPDATE reservations SET status = 'void' WHERE id = p_id AND status <> 'void';
  IF NOT FOUND THEN RETURN; END IF;

  FOR v_freed IN
    WITH freed AS (
      UPDATE reservation_tables SET released_at = now()
       WHERE reservation_id = p_id AND released_at IS NULL
      RETURNING ticket_type_id
    )
    SELECT ticket_type_id, count(*)::int AS n FROM freed GROUP BY ticket_type_id
  LOOP
    UPDATE ticket_types SET sold = greatest(sold - v_freed.n, 0) WHERE id = v_freed.ticket_type_id;
  END LOOP;
END;
$$;

-- ── Only the server may call these ───────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION admin_set_tier_tables(uuid, jsonb, int) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_set_tier_tables(uuid, jsonb, int) TO service_role;
REVOKE EXECUTE ON FUNCTION create_reservation(text, uuid, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION create_reservation(text, uuid, text, text, text, text, jsonb) TO service_role;
REVOKE EXECUTE ON FUNCTION admin_void_reservation(text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_void_reservation(text) TO service_role;
REVOKE EXECUTE ON FUNCTION admin_update_tier(uuid, text, numeric, int) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_update_tier(uuid, text, numeric, int) TO service_role;

-- ── Tables wherever a Reservation's tickets are shown ─────────────────────────
-- One Reservation's tickets, one entry per Tier in Tier order:
-- { ticket_type_name, quantity, tables: ["A1", …], guests_per_table }.
-- tables is [] and guests_per_table null for standing tickets. A voided
-- Reservation still lists the Tables it had. The counter reads it straight
-- after a Reservation is made, for the ticket card.
CREATE OR REPLACE FUNCTION reservation_items_json(p_reservation_id text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'ticket_type_name', COALESCE(tt.name, '(deleted)'),
           'quantity',         ri.quantity,
           'tables',           COALESCE((
             SELECT jsonb_agg(rt.label ORDER BY rt.assigned_at)
               FROM reservation_tables rt
              WHERE rt.reservation_id = ri.reservation_id AND rt.ticket_type_id = ri.ticket_type_id), '[]'::jsonb),
           'guests_per_table', tt.guests_per_table)
         ORDER BY tt.sort_order NULLS LAST), '[]'::jsonb)
    FROM reservation_items ri
    LEFT JOIN ticket_types tt ON tt.id = ri.ticket_type_id
   WHERE ri.reservation_id = p_reservation_id;
$$;

-- As 0003, with each Tier's Tables in the items. No buyer email or phone (ADR-0004).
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

  SELECT id, event_id, buyer_name, status INTO v_reservation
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
      'items',          v_items,
      'scanned_at',     v_scanned_at
    );
  END IF;

  RETURN jsonb_build_object(
    'code',           'admitted',
    'reservation_id', v_reservation.id,
    'buyer_name',     v_reservation.buyer_name,
    'items',          v_items
  );
END;
$$;

-- As 0010, with each Tier's Tables in the items, so offline Scans show them too.
CREATE OR REPLACE FUNCTION gate_get_list(p_event_id uuid, p_gate_pin text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event record;
BEGIN
  SELECT id, gate_pin, date_time INTO v_event FROM events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('code', 'not_found');
  END IF;
  IF v_event.gate_pin != p_gate_pin THEN
    RETURN jsonb_build_object('code', 'invalid_pin');
  END IF;

  RETURN jsonb_build_object(
    'code',         'ok',
    'event_id',     v_event.id,
    'doors_at',     v_event.date_time,
    'generated_at', now(),
    'reservations', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id',          r.id,
               'buyer_name',  r.buyer_name,
               'void',        r.status = 'void',
               'admitted_at', sl.scanned_at,
               'items',       reservation_items_json(r.id)
             ) ORDER BY r.id)
        FROM reservations r
        LEFT JOIN scan_logs sl ON sl.reservation_id = r.id
       WHERE r.event_id = p_event_id
    ), '[]'::jsonb)
  );
END;
$$;

-- As 0013, with each Tier's Tables in the items.
CREATE OR REPLACE FUNCTION admin_get_reservations(p_event_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(
           to_jsonb(r) || jsonb_build_object(
           'items',    reservation_items_json(r.id),
           'admitted', EXISTS (SELECT 1 FROM scan_logs sl WHERE sl.reservation_id = r.id))
           ORDER BY r.created_at DESC, r.id), '[]'::jsonb)
    FROM reservations r
   WHERE r.event_id = p_event_id;
$$;

-- As 0009, except a Table counts as its Guests per Table (ADR-0007).
CREATE OR REPLACE FUNCTION admin_get_door_count(p_event_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH per_reservation AS (
    SELECT r.id,
           r.status,
           sl.source,
           COALESCE((SELECT SUM(ri.quantity * COALESCE(tt.guests_per_table, 1))
                       FROM reservation_items ri
                       LEFT JOIN ticket_types tt ON tt.id = ri.ticket_type_id
                      WHERE ri.reservation_id = r.id), 0) AS tickets
      FROM reservations r
      LEFT JOIN scan_logs sl ON sl.reservation_id = r.id
     WHERE r.event_id = p_event_id
  )
  SELECT jsonb_build_object(
    'tickets_sold',              COALESCE(SUM(tickets) FILTER (WHERE status = 'active'), 0),
    'tickets_admitted',          COALESCE(SUM(tickets) FILTER (WHERE source IS NOT NULL), 0),
    'tickets_admitted_gate',     COALESCE(SUM(tickets) FILTER (WHERE source = 'gate'), 0),
    'tickets_admitted_box_office', COALESCE(SUM(tickets) FILTER (WHERE source = 'box_office'), 0),
    'reservations_admitted',     COUNT(*) FILTER (WHERE source IS NOT NULL)
  )
  FROM per_reservation;
$$;

REVOKE EXECUTE ON FUNCTION reservation_items_json(text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION reservation_items_json(text) TO service_role;
REVOKE EXECUTE ON FUNCTION scan_reservation(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION scan_reservation(text, uuid, text) TO service_role;
REVOKE EXECUTE ON FUNCTION gate_get_list(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION gate_get_list(uuid, text) TO service_role;
REVOKE EXECUTE ON FUNCTION admin_get_reservations(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_get_reservations(uuid) TO service_role;
REVOKE EXECUTE ON FUNCTION admin_get_door_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_get_door_count(uuid) TO service_role;

-- The admin's view of an event's Tables, in Tier then list order, with the
-- Reservation holding each one (null = free):
-- [{ ticket_type_id, label, reservation_id }].
CREATE OR REPLACE FUNCTION admin_get_tier_tables(p_event_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'ticket_type_id', vt.ticket_type_id,
           'label',          vt.label,
           'reservation_id', rt.reservation_id)
         ORDER BY tt.sort_order, vt.sort_order), '[]'::jsonb)
    FROM venue_tables vt
    JOIN ticket_types tt ON tt.id = vt.ticket_type_id
    LEFT JOIN reservation_tables rt ON rt.table_id = vt.id AND rt.released_at IS NULL
   WHERE vt.event_id = p_event_id;
$$;
REVOKE EXECUTE ON FUNCTION admin_get_tier_tables(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_get_tier_tables(uuid) TO service_role;

-- As 0006, but a Tier any Reservation ever included can't be deleted, even if
-- every one was voided: voided Reservations keep their tickets and Tables.
-- (Voiding now lowers a table Tier's sold count, so sold alone isn't enough.)
CREATE OR REPLACE FUNCTION admin_delete_tier(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM ticket_types WHERE id = p_id AND sold > 0)
     OR EXISTS (SELECT 1 FROM reservation_items WHERE ticket_type_id = p_id) THEN
    RETURN 'has_bookings';
  END IF;
  DELETE FROM ticket_types WHERE id = p_id;
  RETURN 'ok';
END;
$$;
REVOKE EXECUTE ON FUNCTION admin_delete_tier(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_delete_tier(uuid) TO service_role;

-- As 0010, except a Table counts as its Guests per Table (ADR-0007).
CREATE OR REPLACE FUNCTION admin_get_offline_scan_issues(p_event_id uuid)
RETURNS TABLE (
  reservation_id      text,
  buyer_name          text,
  tickets             int,
  issue               text,
  gate_phone          text,
  offline_scanned_at  timestamptz,
  original_scanned_at timestamptz,
  original_source     text,
  original_gate_phone text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.reservation_id, r.buyer_name,
         COALESCE((SELECT SUM(ri.quantity * COALESCE(tt.guests_per_table, 1))
                     FROM reservation_items ri
                     LEFT JOIN ticket_types tt ON tt.id = ri.ticket_type_id
                    WHERE ri.reservation_id = i.reservation_id), 0)::int,
         i.issue, i.gate_phone, i.offline_scanned_at,
         i.original_scanned_at, i.original_source, i.original_gate_phone
    FROM offline_scan_issues i
    JOIN reservations r ON r.id = i.reservation_id
   WHERE i.event_id = p_event_id
   ORDER BY i.offline_scanned_at DESC;
$$;
REVOKE EXECUTE ON FUNCTION admin_get_offline_scan_issues(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_get_offline_scan_issues(uuid) TO service_role;
