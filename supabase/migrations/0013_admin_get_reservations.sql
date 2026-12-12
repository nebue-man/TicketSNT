-- 0013: the admin buyers list reads Reservations through a database function.
--
-- getReservationsForEvent read the reservations table directly, the only
-- direct table read left (ADR-0006). On the live database service_role has no
-- table privileges, so it failed with "permission denied for table
-- reservations". Every other read goes through a function; this one does now.
--
-- A JSON array, one entry per Reservation, newest first: the reservation's columns, its tickets
-- and whether it has an Admission (a Scan from any gate or the box office).
-- It includes buyer email, phone and NIC, so only service_role may call it.
--
-- Run before deploying the app that calls it.

CREATE OR REPLACE FUNCTION admin_get_reservations(p_event_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(
           to_jsonb(r) || jsonb_build_object(
           'items', COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
                      'ticket_type_name', COALESCE(tt.name, '(deleted)'),
                      'quantity',         ri.quantity)
                    ORDER BY tt.sort_order NULLS LAST)
               FROM reservation_items ri
               LEFT JOIN ticket_types tt ON tt.id = ri.ticket_type_id
              WHERE ri.reservation_id = r.id), '[]'::jsonb),
           'admitted', EXISTS (SELECT 1 FROM scan_logs sl WHERE sl.reservation_id = r.id))
           ORDER BY r.created_at DESC, r.id), '[]'::jsonb)
    FROM reservations r
   WHERE r.event_id = p_event_id;
$$;

REVOKE EXECUTE ON FUNCTION admin_get_reservations(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION admin_get_reservations(uuid) TO service_role;
