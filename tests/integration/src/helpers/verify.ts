import { sql } from "./db";

/**
 * SQL read-backs for verification (trusted connection, bypasses RLS). They observe the state the
 * API produced; they never change it.
 */

export interface EventRow {
  from_status: string | null;
  to_status: string;
  actor_kind: string;
  actor_id: string | null;
  reason: string | null;
}

export function eventsOf(bookingId: string): Promise<EventRow[]> {
  return sql<EventRow>(
    `select from_status::text as from_status, to_status::text as to_status,
            actor_kind::text as actor_kind, actor_id::text as actor_id, reason
       from public.booking_events
      where booking_id = $1
      order by id`,
    [bookingId],
  );
}

export interface BookingState {
  status: string;
  staff_id: string;
  expires_at: Date | null;
  cancellation_reason: string | null;
  status_changed_at: Date | null;
  created_at: Date;
}

export async function bookingState(bookingId: string): Promise<BookingState> {
  const rows = await sql<BookingState>(
    `select status::text as status, staff_id::text as staff_id, expires_at, cancellation_reason,
            status_changed_at, created_at
       from public.bookings where id = $1`,
    [bookingId],
  );
  const row = rows[0];
  if (!row) throw new Error(`booking ${bookingId} not found`);
  return row;
}

export interface ActiveBooking {
  id: string;
  status: string;
  staff_id: string;
  customer_id: string | null;
  start_at: Date;
}

/** Active bookings of `staffIds` whose blocked range overlaps `[from, to)`. */
export function activeBookings(staffIds: string[], from: Date, to: Date): Promise<ActiveBooking[]> {
  return sql<ActiveBooking>(
    `select id::text as id, status::text as status, staff_id::text as staff_id,
            customer_id::text as customer_id, start_at
       from public.bookings
      where staff_id = any ($1::uuid[])
        and status in ('pending', 'confirmed')
        and tstzrange(start_at, blocked_until, '[)') && tstzrange($2::timestamptz, $3::timestamptz, '[)')
      order by start_at, staff_id`,
    [staffIds, from.toISOString(), to.toISOString()],
  );
}

export interface ClientProfileRow {
  id: string;
  customer_id: string | null;
  display_name: string;
  phone: string | null;
  email: string | null;
  first_visit_at: Date | null;
  last_visit_at: Date | null;
}

export async function clientProfile(id: string): Promise<ClientProfileRow> {
  const rows = await sql<ClientProfileRow>(
    `select id::text as id, customer_id::text as customer_id, display_name, phone, email,
            first_visit_at, last_visit_at
       from public.client_salon_profiles where id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) throw new Error(`client profile ${id} not found`);
  return row;
}

export interface DeliveryRow {
  channel: string;
  status: string;
  attempts: number;
  next_attempt_at: string | null;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  booking_id: string | null;
  payload: Record<string, unknown>;
  read_at: Date | null;
  deliveries: DeliveryRow[];
}

/** Every notification of a booking with its outbox rows (all recipients). */
export function notificationsOf(bookingId: string): Promise<NotificationRow[]> {
  return sql<NotificationRow>(
    `select n.id::text as id, n.user_id::text as user_id, n.type::text as type,
            n.booking_id::text as booking_id, n.payload, n.read_at,
            coalesce(
              json_agg(
                json_build_object(
                  'channel', d.channel::text,
                  'status', d.status::text,
                  'attempts', d.attempts,
                  'next_attempt_at', d.next_attempt_at
                ) order by d.id
              ) filter (where d.id is not null),
              '[]'::json
            ) as deliveries
       from public.notifications n
       left join public.notification_deliveries d on d.notification_id = n.id
      where n.booking_id = $1
      group by n.id
      order by n.created_at, n.id`,
    [bookingId],
  );
}
