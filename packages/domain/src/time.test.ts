import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIME_ZONE,
  addMinutes,
  timeZoneOffsetMinutes,
  utcToZoned,
  zonedTimeToUtc,
} from "./time";

const TZ = DEFAULT_TIME_ZONE;

/**
 * Facts from the IANA time zone database (release 2026c and later) for Africa/Casablanca:
 *  - 2018 → 20 Sep 2026: UTC+1, with a switch to UTC+0 around Ramadan
 *    (2026: 15 Feb → 22 Mar).
 *  - From 20 Sep 2026, 02:00 local (decree 2.26.530): permanent UTC+0, no seasonal changes.
 * If these tests fail on a machine, its runtime ships tz data older than 2026c and would
 * compute wrong appointment times: update Node/ICU there; never edit the expectations.
 */
const OUTDATED = "runtime tz data predates 2026c (Morocco back to UTC+0 on 2026-09-20)";

describe("U-DOM-02 Africa/Casablanca conversions", () => {
  it("was UTC+1 outside Ramadan before 20 September 2026", () => {
    expect(timeZoneOffsetMinutes(new Date("2025-11-21T12:00:00Z"), TZ)).toBe(60);
    expect(timeZoneOffsetMinutes(new Date("2026-06-01T12:00:00Z"), TZ)).toBe(60);
  });

  it("was UTC+0 during the 2026 Ramadan period", () => {
    expect(timeZoneOffsetMinutes(new Date("2026-03-01T12:00:00Z"), TZ)).toBe(0);
  });

  it("is permanently UTC+0 from 20 September 2026", () => {
    for (const iso of [
      "2026-09-21T12:00:00Z",
      "2026-11-21T12:00:00Z",
      "2027-02-25T12:00:00Z",
      "2027-07-15T12:00:00Z",
      "2030-01-01T12:00:00Z",
    ]) {
      expect(timeZoneOffsetMinutes(new Date(iso), TZ), `${iso}: ${OUTDATED}`).toBe(0);
    }
  });

  it("converts a 10:00 appointment correctly on both sides of the change", () => {
    expect(zonedTimeToUtc("2026-09-19", "10:00", TZ).toISOString()).toBe(
      "2026-09-19T09:00:00.000Z",
    );
    expect(zonedTimeToUtc("2026-09-21", "10:00", TZ).toISOString(), OUTDATED).toBe(
      "2026-09-21T10:00:00.000Z",
    );
  });

  it("handles the change night: clocks went back from 02:00 to 01:00", () => {
    expect(utcToZoned(new Date("2026-09-20T00:30:00Z"), TZ).time).toBe("01:30"); // UTC+1
    expect(utcToZoned(new Date("2026-09-20T01:30:00Z"), TZ).time).toBe("01:30"); // UTC+0
    // The repeated local time resolves to one of its two real instants and round-trips.
    const repeated = zonedTimeToUtc("2026-09-20", "01:30", TZ).toISOString();
    expect(["2026-09-20T00:30:00.000Z", "2026-09-20T01:30:00.000Z"]).toContain(repeated);
    expect(utcToZoned(new Date(repeated), TZ).time).toBe("01:30");
  });

  it("knows that the calendar day of the change lasted 25 hours", () => {
    const start = zonedTimeToUtc("2026-09-20", "00:00", TZ).getTime();
    const end = zonedTimeToUtc("2026-09-21", "00:00", TZ).getTime();
    expect((end - start) / 3_600_000).toBe(25);
  });

  it("round-trips local → UTC → local, keeping the wall-clock schedule", () => {
    for (const date of ["2025-11-21", "2026-03-01", "2026-06-01", "2026-11-21", "2027-07-15"]) {
      for (const time of ["00:00", "09:30", "13:15", "23:45"]) {
        const local = utcToZoned(zonedTimeToUtc(date, time, TZ), TZ);
        expect(local.date).toBe(date);
        expect(local.time).toBe(time);
      }
    }
  });

  it("returns ISO weekdays (1 = Monday … 7 = Sunday)", () => {
    expect(utcToZoned(new Date("2026-11-23T10:00:00Z"), TZ).isoWeekday).toBe(1); // Monday
    expect(utcToZoned(new Date("2026-11-27T10:00:00Z"), TZ).isoWeekday).toBe(5); // Friday
    expect(utcToZoned(new Date("2026-11-22T10:00:00Z"), TZ).isoWeekday).toBe(7); // Sunday
  });

  it("uses the local date, not the UTC date, near midnight", () => {
    // 23:30 UTC on 1 June 2026 was 00:30 on Tuesday 2 June in Casablanca (UTC+1 then).
    expect(utcToZoned(new Date("2026-06-01T23:30:00Z"), TZ)).toEqual({
      date: "2026-06-02",
      time: "00:30",
      isoWeekday: 2,
    });
  });

  it("rejects malformed input", () => {
    expect(() => zonedTimeToUtc("2026-11-21", "24:00", TZ)).toThrow(RangeError);
    expect(() => zonedTimeToUtc("21/11/2026", "10:00", TZ)).toThrow(RangeError);
  });

  it("adds exact durations", () => {
    expect(addMinutes(new Date("2026-11-21T09:00:00Z"), 45).toISOString()).toBe(
      "2026-11-21T09:45:00.000Z",
    );
  });
});
