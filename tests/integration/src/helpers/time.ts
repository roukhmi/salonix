import { addMinutes, utcToZoned, zonedTimeToUtc } from "@salonix/domain";

/**
 * Salon schedule time helpers for tests. Offsets always come from the tz database (Node's ICU via
 * `@salonix/domain`, whose U-DOM-02 test fails on tz data older than 2026c) — never hard-coded.
 * Africa/Casablanca has been permanently UTC+0 since 2026-09-20.
 */
export const SALON_TZ = "Africa/Casablanca";

export { addMinutes };

/** `YYYY-MM-DD` of the local calendar day `days` after today in `timeZone`. */
export function localDate(days = 0, timeZone = SALON_TZ): string {
  const today = utcToZoned(new Date(), timeZone).date;
  return addDays(today, days);
}

/** Pure calendar arithmetic on a `YYYY-MM-DD` string (no time zone involved). */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days))
    .toISOString()
    .slice(0, 10);
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a calendar date. */
export function isoWeekday(date: string): number {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** The UTC instant of local wall-clock `time` (`HH:MM`) on `date` in `timeZone`. */
export function at(date: string, time: string, timeZone = SALON_TZ): Date {
  return zonedTimeToUtc(date, time, timeZone);
}

/** `YYYY-MM-DDTHH:MM`, the salon wall-clock form used by notification payloads (`start_local`). */
export function wallClock(instant: Date, timeZone = SALON_TZ): string {
  const local = utcToZoned(instant, timeZone);
  return `${local.date}T${local.time}`;
}

/**
 * The first start on the salon's clock grid (local minutes since midnight divisible by
 * `intervalMinutes`) at or after `now + minutesFromNow`.
 */
export function nextGridStart(
  minutesFromNow: number,
  intervalMinutes: number,
  timeZone = SALON_TZ,
): Date {
  const earliest = addMinutes(new Date(), minutesFromNow);
  // Seconds count: a start must not be before `earliest`.
  const local = utcToZoned(earliest, timeZone);
  const [hours, minutes] = local.time.split(":").map(Number);
  const hasSeconds = earliest.getUTCSeconds() !== 0 || earliest.getUTCMilliseconds() !== 0;
  const minuteOfDay = (hours ?? 0) * 60 + (minutes ?? 0) + (hasSeconds ? 1 : 0);
  const aligned = Math.ceil(minuteOfDay / intervalMinutes) * intervalMinutes;
  if (aligned >= 24 * 60) return at(addDays(local.date, 1), "00:00", timeZone);
  return at(local.date, hhmm(aligned), timeZone);
}

/**
 * A start soon after now for salons open 00:00–23:59 every day (`ALL_DAY_HOURS`): the first grid
 * start at or after `now + minutesFromNow` whose `[start, start + duration)` stays inside the local
 * day, else 00:00 the next day. Lets tests book near "now" whatever time CI runs.
 */
export function soonStart(
  minutesFromNow: number,
  intervalMinutes: number,
  durationMinutes: number,
  timeZone = SALON_TZ,
): Date {
  const start = nextGridStart(minutesFromNow, intervalMinutes, timeZone);
  const local = utcToZoned(start, timeZone);
  const [hours, minutes] = local.time.split(":").map(Number);
  if ((hours ?? 0) * 60 + (minutes ?? 0) + durationMinutes > 23 * 60 + 59) {
    return at(addDays(local.date, 1), "00:00", timeZone);
  }
  return start;
}

/** `HH:MM` for a minute of the day. */
export function hhmm(minuteOfDay: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minuteOfDay / 60))}:${pad(minuteOfDay % 60)}`;
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
