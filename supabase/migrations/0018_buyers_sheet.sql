-- 0018: Buyers sheet (ADR-0010).
--
-- Everything the admin's Excel download needs for one event, in one read:
--   {
--     tiers: [{ id, name, guests_per_table }]        -- every Tier, in Tiers-page order
--     lines: [{ reservation_id, buyer_name, buyer_phone, buyer_email, nic,
--               booked_at, admitted_at, door_sale,
--               ticket_type_id, tier_name, quantity, guests_per_table, table_numbers }]
--   }
-- One line per active Reservation per Tier (voided Reservations are left out).
-- ticket_type_id and tier_name are null for a Tier that no longer exists.
-- admitted_at is the Admission time (null if not admitted); door_sale is true
-- when the Admission was the box-office sale itself. table_numbers is the
-- typed table number(s), or the Tables given under 0014, joined with ", ".
-- It includes buyer email, phone and NIC, so only service_role may call it.
--
-- Read-only: run before deploying the app that calls it. Safe to run more
-- than once. Run in the Supabase SQL editor.

CREATE OR REPLACE FUNCTION admin_get_buyers_sheet(p_event_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'tiers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', tt.id, 'name', tt.name, 'guests_per_table', tt.guests_per_table)
             ORDER BY tt.sort_order, tt.name, tt.id)
        FROM ticket_types tt
       WHERE tt.event_id = p_event_id), '[]'::jsonb),
    'lines', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'reservation_id',   l.reservation_id,
               'buyer_name',       l.buyer_name,
               'buyer_phone',      l.buyer_phone,
               'buyer_email',      l.buyer_email,
               'nic',              l.nic,
               'booked_at',        l.created_at,
               'admitted_at',      l.scanned_at,
               'door_sale',        COALESCE(l.source = 'box_office', false),
               'ticket_type_id',   l.ticket_type_id,
               'tier_name',        l.tier_name,
               'quantity',         l.quantity,
               'guests_per_table', l.guests_per_table,
               'table_numbers',    l.table_numbers)
             ORDER BY l.reservation_id, l.ticket_type_id)
        FROM (
          SELECT r.id AS reservation_id, r.buyer_name, r.buyer_phone, r.buyer_email, r.nic, r.created_at,
                 sl.scanned_at, sl.source,
                 tt.id AS ticket_type_id, tt.name AS tier_name, tt.guests_per_table,
                 SUM(ri.quantity)::int AS quantity,
                 NULLIF(concat_ws(', ',
                   string_agg(ri.table_number, ', ' ORDER BY ri.table_number),
                   (SELECT string_agg(rt.label, ', ' ORDER BY rt.assigned_at)
                      FROM reservation_tables rt
                     WHERE rt.reservation_id = r.id AND rt.ticket_type_id = tt.id
                       AND NOT EXISTS (SELECT 1 FROM reservation_items x
                                        WHERE x.reservation_id = r.id AND x.ticket_type_id = tt.id
                                          AND x.table_number IS NOT NULL))
                 ), '') AS table_numbers
            FROM reservations r
            JOIN reservation_items ri ON ri.reservation_id = r.id
            LEFT JOIN ticket_types tt ON tt.id = ri.ticket_type_id
            LEFT JOIN scan_logs sl ON sl.reservation_id = r.id
           WHERE r.event_id = p_event_id AND r.status = 'active'
           GROUP BY r.id, sl.scanned_at, sl.source, tt.id
        ) l), '[]'::jsonb)
  );
$$;

REVOKE EXECUTE ON FUNCTION admin_get_buyers_sheet(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_get_buyers_sheet(uuid) TO service_role;
