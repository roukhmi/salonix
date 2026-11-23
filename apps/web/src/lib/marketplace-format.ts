import { INTL_LOCALES, type Locale } from "@salonix/validation";

/**
 * Display helpers for salon-local values. Calendar dates and wall-clock times arrive already in
 * the salon's time zone (`YYYY-MM-DD`, `HH:MM`, `start_local` computed by Postgres), so they are
 * formatted as UTC values and never converted again: the browser's time zone data may predate
 * Morocco's 2026-09-20 change (see @salonix/domain time.ts).
 */
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATE_TIME_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/;
const TIME_RE = /^(\d{2}):(\d{2})/;

function utcNoon(date: string): Date {
  const match = DATE_RE.exec(date);
  if (!match) throw new RangeError(`Invalid local date: ${date}`);
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
}

/** A salon-local calendar date (`YYYY-MM-DD`) in the active language, Latin digits. */
export function formatLocalDate(
  date: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" },
): string {
  return new Intl.DateTimeFormat(INTL_LOCALES[locale], {
    ...options,
    timeZone: "UTC",
    numberingSystem: "latn",
  }).format(utcNoon(date));
}

/** `start_local` (`YYYY-MM-DDTHH:MM`) split into its date and `HH:MM` parts. */
export function splitLocalDateTime(value: string): { date: string; time: string } | null {
  const match = LOCAL_DATE_TIME_RE.exec(value);
  return match ? { date: match[1]!, time: match[2]! } : null;
}

/** `09:00:00` or `09:00` → `09:00`. */
export function shortTime(value: string): string {
  const match = TIME_RE.exec(value);
  return match ? `${match[1]}:${match[2]}` : value;
}

/** Calendar date `days` after `date` (both `YYYY-MM-DD`). */
export function addDays(date: string, days: number): string {
  const next = utcNoon(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a calendar date. */
export function isoWeekdayOf(date: string): number {
  const day = utcNoon(date).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Localized weekday name for an ISO weekday (1 = Monday). 2024-01-01 was a Monday. */
export function weekdayName(
  isoWeekday: number,
  locale: Locale,
  style: "long" | "short" = "long",
): string {
  return new Intl.DateTimeFormat(INTL_LOCALES[locale], { weekday: style, timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, isoWeekday, 12)),
  );
}

/** A rating average with one decimal ("4,5" in French), Latin digits. */
export function formatRating(value: number, locale: Locale): string {
  return new Intl.NumberFormat(INTL_LOCALES[locale], {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    numberingSystem: "latn",
  }).format(value);
}

/** Minutes split into whole hours and remaining minutes. */
export function durationParts(totalMinutes: number): { hours: number; minutes: number } {
  const safe = Math.max(0, Math.round(totalMinutes));
  return { hours: Math.floor(safe / 60), minutes: safe % 60 };
}

export interface HoursInterval {
  opensAt: string;
  closesAt: string;
}

/** Opening hours grouped by ISO weekday 1–7 (split shifts sorted); empty array = closed. */
export function hoursByWeekday(
  rows: readonly { weekday: number; opens_at: string; closes_at: string }[],
): HoursInterval[][] {
  const days: HoursInterval[][] = [[], [], [], [], [], [], []];
  for (const row of rows) {
    if (row.weekday < 1 || row.weekday > 7) continue;
    days[row.weekday - 1]!.push({
      opensAt: shortTime(row.opens_at),
      closesAt: shortTime(row.closes_at),
    });
  }
  for (const day of days) day.sort((a, b) => a.opensAt.localeCompare(b.opensAt));
  return days;
}

/** First character of a name (any script), for placeholder avatars. */
export function initialOf(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toLocaleUpperCase() : "?";
}

/** Part of the day a local `HH:MM` time belongs to, for grouping time slots. */
export function dayPeriod(time: string): "morning" | "afternoon" | "evening" {
  const hour = Number(time.slice(0, 2));
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}
