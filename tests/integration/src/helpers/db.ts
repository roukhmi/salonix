import pg from "pg";
import { getDbUrl } from "./env";

let pool: pg.Pool | undefined;

/**
 * Trusted direct Postgres connection (`SUPABASE_DB_URL`, superuser). Used only for setup that no
 * API can do (moving `expires_at` or a start time into the past, simulating the pg_cron scheduler)
 * and for verifying invariants in SQL. The operation under test always goes through the real API
 * with a real user session.
 */
export function db(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: getDbUrl(), max: 12, allowExitOnIdle: true });
  return pool;
}

export async function sql<T extends pg.QueryResultRow = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const result = await db().query<T>(text, values);
  return result.rows;
}

/** A dedicated connection (its own backend), for racing a scheduler call against API calls. */
export async function dedicatedConnection(): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: getDbUrl() });
  await client.connect();
  return client;
}

/**
 * Pairs of active (`pending`/`confirmed`) bookings of the same staff member whose
 * `[start_at, blocked_until)` ranges overlap — the invariant `bookings_no_overlap` must keep at 0.
 * Without `staffIds` the whole database is checked.
 */
export async function overlappingActivePairs(staffIds?: string[]): Promise<number> {
  const rows = await sql<{ pairs: number }>(
    `select count(*)::int as pairs
       from public.bookings a
       join public.bookings b
         on a.staff_id = b.staff_id
        and a.id < b.id
        and tstzrange(a.start_at, a.blocked_until, '[)') && tstzrange(b.start_at, b.blocked_until, '[)')
      where a.status in ('pending', 'confirmed')
        and b.status in ('pending', 'confirmed')
        and ($1::uuid[] is null or a.staff_id = any ($1::uuid[]))`,
    [staffIds ?? null],
  );
  return rows[0]?.pairs ?? -1;
}

/** Setup shortcut: makes a pending booking overdue (no API can move `expires_at`). */
export async function makePendingOverdue(bookingId: string, secondsAgo = 60): Promise<void> {
  const rows = await sql(
    `update public.bookings
        set expires_at = now() - make_interval(secs => $2)
      where id = $1 and status = 'pending'
      returning id`,
    [bookingId, secondsAgo],
  );
  if (rows.length !== 1) throw new Error(`booking ${bookingId} is not pending`);
}

/**
 * Setup shortcut: moves a booking to start at `startAt`, keeping its duration and buffer (e.g.
 * into the past so a customer booking can be completed, or to within 2 h for reminders). No API
 * can create a customer booking in the past.
 */
export async function moveBooking(bookingId: string, startAt: Date): Promise<void> {
  const rows = await sql(
    `update public.bookings
        set end_at = $2::timestamptz + (end_at - start_at),
            blocked_until = $2::timestamptz + (blocked_until - start_at),
            start_at = $2::timestamptz
      where id = $1
      returning id`,
    [bookingId, startAt.toISOString()],
  );
  if (rows.length !== 1) throw new Error(`booking ${bookingId} not found`);
}

/** Setup shortcut: back-dates `created_at` (reminder rule "created more than 24 h before start"). */
export async function backdateBookingCreation(bookingId: string, createdAt: Date): Promise<void> {
  const rows = await sql(`update public.bookings set created_at = $2 where id = $1 returning id`, [
    bookingId,
    createdAt.toISOString(),
  ]);
  if (rows.length !== 1) throw new Error(`booking ${bookingId} not found`);
}

/**
 * Test hygiene for the shared CI database: marks the e-mail outbox rows still queued for test users
 * (`int+…@salonix.test`) as skipped once a suite has asserted them. The deliver-notifications worker
 * drains the queue oldest first, 50 rows per call, so hundreds of leftover test e-mails would
 * otherwise sit in front of the rows a later suite (INT-20) queues and expects to be sent.
 */
export async function skipQueuedTestEmails(): Promise<number> {
  const rows = await sql<{ skipped: number }>(
    `with skipped as (
       update public.notification_deliveries d
          set status = 'skipped',
              next_attempt_at = null,
              last_error = 'integration test cleanup: not sent'
         from public.notifications n
         join auth.users u on u.id = n.user_id
        where d.notification_id = n.id
          and d.status = 'pending'
          and u.email like 'int+%@salonix.test'
       returning d.id
     )
     select count(*)::int as skipped from skipped`,
  );
  return rows[0]?.skipped ?? 0;
}
