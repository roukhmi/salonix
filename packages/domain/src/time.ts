/**
 * Time helpers for salon schedules. Instants are UTC `Date`s; schedules are local wall-clock
 * times in the salon's IANA zone. Morocco's legal time is set by decree and changes: UTC+1 with
 * Ramadan switches from 2018, then permanent UTC+0 since 20 September 2026 (decree 2.26.530,
 * tz database 2026c). Offsets are therefore always derived from the time zone database and
 * never hard-coded.
 */
export const DEFAULT_TIME_ZONE = "Africa/Casablanca";

export interface LocalDateTime {
  /** `YYYY-MM-DD` */
  date: string;
  /** `HH:MM` (24 h) */
  time: string;
  /** ISO weekday: 1 = Monday … 7 = Sunday (matches the database). */
  isoWeekday: number;
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    partsFormatters.set(timeZone, formatter);
  }
  return formatter;
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function zonedParts(instant: Date, timeZone: string) {
  const parts: Record<string, string> = {};
  for (const part of partsFormatter(timeZone).formatToParts(instant)) parts[part.type] = part.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    isoWeekday: WEEKDAYS[parts.weekday ?? ""] ?? Number.NaN,
  };
}

/** Offset of `timeZone` from UTC at `instant`, in minutes (e.g. 60 for UTC+1). */
export function timeZoneOffsetMinutes(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const wholeSeconds = Math.floor(instant.getTime() / 1000) * 1000;
  return Math.round((asUtc - wholeSeconds) / 60_000);
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Converts a local wall-clock time in `timeZone` to the UTC instant. Throws on malformed input.
 * A wall-clock time skipped by an offset change is read with the pre-transition offset, as
 * PostgreSQL does. In Morocco such times fall around 02:00–03:00, outside salon hours.
 */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const d = DATE_RE.exec(date);
  const t = TIME_RE.exec(time);
  if (!d || !t) throw new RangeError(`Invalid local date/time: ${date} ${time}`);
  const wallClockAsUtc = Date.UTC(
    Number(d[1]),
    Number(d[2]) - 1,
    Number(d[3]),
    Number(t[1]),
    Number(t[2]),
  );
  // Two passes resolve the offset correctly on both sides of a transition.
  const firstGuess =
    wallClockAsUtc - timeZoneOffsetMinutes(new Date(wallClockAsUtc), timeZone) * 60_000;
  const secondGuess =
    wallClockAsUtc - timeZoneOffsetMinutes(new Date(firstGuess), timeZone) * 60_000;
  return new Date(secondGuess);
}

/** Local date, time and ISO weekday of `instant` in `timeZone`. */
export function utcToZoned(instant: Date, timeZone: string): LocalDateTime {
  const p = zonedParts(instant, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
    isoWeekday: p.isoWeekday,
  };
}

/** Adds whole minutes to an instant (durations are exact, independent of offsets). */
export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * 60_000);
}
