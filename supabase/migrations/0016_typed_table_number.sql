-- 0016: Typed table numbers (ADR-0008, replaces the Table list of ADR-0007).
--
-- Staff type the table number on the booking form; nothing is given out
-- automatically any more. It's stored on the Reservation's table-Tier ticket
-- line, so create_reservation and create_door_sale keep the same arguments:
-- each item in p_items may carry "table_number". It's kept only for a table
-- Tier (Guests per Table set), and may be left out.
--
-- A table Tier's capacity is set by the admin like any other Tier's. Guests per
-- Table still marks a table Tier and still counts in the Door count.
--
-- Reservations made under 0014 keep the Tables they were given. The 0014 Table
-- list functions (admin_set_tier_tables, admin_get_tier_tables) stay but the
-- app no longer calls them.
--
-- Run AFTER 0015, before or after deploying the app (both versions work with
-- it). Safe to run more than once. Run in the Supabase SQL editor.

ALTER TABLE reservation_items ADD COLUMN IF NOT EXISTS table_number text;
ALTER TABLE reservation_items DROP CONSTRAINT IF EXISTS reservation_items_table_number_check;
ALTER TABLE reservation_items ADD CONSTRAINT reservation_items_table_number_check
  CHECK (table_number IS NULL OR char_length(table_number) BETWEEN 1 AND 40);

-- ── Admin: a Tier comes with a table, or not ──────────────────────────────────
-- p_guests_per_table NULL makes it a standing Tier. Answers 'ok', 'not_found',
-- 'invalid_guests', or 'has_bookings' (switching on or off once tickets are
-- sold would change what those tickets count as in the Door count).
CREATE OR REPLACE FUNCTION admin_set_tier_guests(p_tier_id uuid, p_guests_per_table int)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_tier record;
BEGIN
  SELECT * INTO v_tier FROM ticket_types WHERE id = p_tier_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF p_guests_per_table IS NOT NULL AND p_guests_per_table < 1 THEN RETURN 'invalid_guests'; END IF;
  IF (v_tier.guests_per_table IS NULL) <> (p_guests_per_table IS NULL)
     AND EXISTS (SELECT 1 FROM reservation_items WHERE ticket_type_id = p_tier_id) THEN
    RETURN 'has_bookings';
  END IF;
  UPDATE ticket_types SET guests_per_table = p_guests_per_table WHERE id = p_tier_id;
  RETURN 'ok';
END;
$$;

-- As 0006 again: every Tier's capacity is the admin's to set.
CREATE OR REPLACE FUNCTION admin_update_tier(
  p_id       uuid,
  p_name     text,
  p_price    numeric,
  p_capacity int
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_sold int;
BEGIN
  SELECT sold INTO v_sold FROM ticket_types WHERE id = p_id;
  IF p_capacity < v_sold THEN
    RETURN 'capacity_too_low:' || v_sold::text;
  END IF;
  UPDATE ticket_types SET name = p_name, price = p_price, capacity = p_capacity WHERE id = p_id;
  RETURN 'ok';
END;
$$;

-- ── Reservations keep the typed table number ──────────────────────────────────
-- As 0004, plus: a table Tier's item keeps its "table_number" (trimmed; blank
-- means none). Standing Tiers ignore it.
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

    UPDATE ticket_types
       SET sold = sold + v_quantity
     WHERE id = v_type_id
    RETURNING guests_per_table INTO v_guests;

    INSERT INTO reservation_items (reservation_id, ticket_type_id, quantity, table_number)
    VALUES (p_id, v_type_id, v_quantity,
            CASE WHEN v_guests IS NOT NULL THEN NULLIF(btrim(v_item->>'table_number'), '') END);
  END LOOP;

  RETURN p_id;
END;
$$;

-- As 0014: voiding gives a Reservation's table tickets back to their Tier (and
-- frees any Table it was given under 0014). Standing tickets aren't given back.
CREATE OR REPLACE FUNCTION admin_void_reservation(p_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE reservations SET status = 'void' WHERE id = p_id AND status <> 'void';
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE reservation_tables SET released_at = now()
   WHERE reservation_id = p_id AND released_at IS NULL;

  UPDATE ticket_types tt
     SET sold = greatest(tt.sold - ri.quantity, 0)
    FROM reservation_items ri
   WHERE ri.reservation_id = p_id
     AND ri.ticket_type_id = tt.id
     AND tt.guests_per_table IS NOT NULL;
END;
$$;

-- ── Wherever a Reservation's tickets are shown ────────────────────────────────
-- As 0014: { ticket_type_name, quantity, tables, guests_per_table }. tables is
-- now [the typed table number], or the Tables given under 0014, or [].
CREATE OR REPLACE FUNCTION reservation_items_json(p_reservation_id text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'ticket_type_name', COALESCE(tt.name, '(deleted)'),
           'quantity',         ri.quantity,
           'tables',           CASE
             WHEN ri.table_number IS NOT NULL THEN jsonb_build_array(ri.table_number)
             ELSE COALESCE((
               SELECT jsonb_agg(rt.label ORDER BY rt.assigned_at)
                 FROM reservation_tables rt
                WHERE rt.reservation_id = ri.reservation_id AND rt.ticket_type_id = ri.ticket_type_id), '[]'::jsonb)
           END,
           'guests_per_table', tt.guests_per_table)
         ORDER BY tt.sort_order NULLS LAST), '[]'::jsonb)
    FROM reservation_items ri
    LEFT JOIN ticket_types tt ON tt.id = ri.ticket_type_id
   WHERE ri.reservation_id = p_reservation_id;
$$;

-- ── Only the server may call these ───────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION admin_set_tier_guests(uuid, int) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_set_tier_guests(uuid, int) TO service_role;
REVOKE EXECUTE ON FUNCTION admin_update_tier(uuid, text, numeric, int) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_update_tier(uuid, text, numeric, int) TO service_role;
REVOKE EXECUTE ON FUNCTION create_reservation(text, uuid, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION create_reservation(text, uuid, text, text, text, text, jsonb) TO service_role;
REVOKE EXECUTE ON FUNCTION admin_void_reservation(text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_void_reservation(text) TO service_role;
REVOKE EXECUTE ON FUNCTION reservation_items_json(text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION reservation_items_json(text) TO service_role;
