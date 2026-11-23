import { describe, expect, it } from "vitest";
import {
  bookingTiming,
  effectiveBookingMode,
  groupSlotsByStart,
  isOnSlotGrid,
  type SlotRow,
} from "./slots";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

describe("U-DOM-04 booking helpers", () => {
  it("groups slots by start time and keeps every free staff member", () => {
    const slots: SlotRow[] = [
      { staff_id: A, start_at: "2027-01-15T10:00:00+00:00", end_at: "2027-01-15T10:30:00+00:00" },
      { staff_id: B, start_at: "2027-01-15T10:00:00+00:00", end_at: "2027-01-15T10:30:00+00:00" },
      { staff_id: A, start_at: "2027-01-15T10:15:00+00:00", end_at: "2027-01-15T10:45:00+00:00" },
    ];
    expect(groupSlotsByStart(slots)).toEqual([
      {
        startAt: "2027-01-15T10:00:00+00:00",
        endAt: "2027-01-15T10:30:00+00:00",
        staffIds: [A, B],
      },
      { startAt: "2027-01-15T10:15:00+00:00", endAt: "2027-01-15T10:45:00+00:00", staffIds: [A] },
    ]);
  });

  it("treats equal instants written differently as the same time and sorts by instant", () => {
    const grouped = groupSlotsByStart([
      { staff_id: A, start_at: "2027-01-15T11:00:00Z", end_at: "2027-01-15T11:30:00Z" },
      { staff_id: B, start_at: "2027-01-15T10:00:00+00:00", end_at: "2027-01-15T10:30:00+00:00" },
      { staff_id: A, start_at: "2027-01-15T10:00:00Z", end_at: "2027-01-15T10:30:00Z" },
    ]);
    expect(grouped.map((option) => [option.startAt, option.staffIds])).toEqual([
      ["2027-01-15T10:00:00+00:00", [B, A]],
      ["2027-01-15T11:00:00Z", [A]],
    ]);
  });

  it("does not repeat a staff member listed twice for one time", () => {
    const row = { staff_id: A, start_at: "2027-01-15T10:00:00Z", end_at: "2027-01-15T10:30:00Z" };
    expect(groupSlotsByStart([row, row])[0]?.staffIds).toEqual([A]);
  });

  it("returns no options for no slots and rejects invalid instants", () => {
    expect(groupSlotsByStart([])).toEqual([]);
    expect(() => groupSlotsByStart([{ staff_id: A, start_at: "soon", end_at: "later" }])).toThrow(
      RangeError,
    );
  });

  it("sums durations and keeps the largest buffer, like the database", () => {
    expect(
      bookingTiming([
        { durationMinutes: 30, bufferMinutes: 5 },
        { durationMinutes: 45, bufferMinutes: 10 },
        { durationMinutes: 15, bufferMinutes: 0 },
      ]),
    ).toEqual({ durationMinutes: 90, bufferMinutes: 10 });
  });

  it("rejects empty or invalid service timings", () => {
    expect(() => bookingTiming([])).toThrow(RangeError);
    expect(() => bookingTiming([{ durationMinutes: 0, bufferMinutes: 0 }])).toThrow(RangeError);
    expect(() => bookingTiming([{ durationMinutes: 30, bufferMinutes: -5 }])).toThrow(RangeError);
    expect(() => bookingTiming([{ durationMinutes: 12.5, bufferMinutes: 0 }])).toThrow(RangeError);
  });

  it("each service follows its override or the salon; manual as soon as one is manual", () => {
    expect(effectiveBookingMode("automatic", [])).toBe("automatic");
    expect(effectiveBookingMode("manual", [null, undefined])).toBe("manual");
    // An automatic override works on a manual salon…
    expect(effectiveBookingMode("manual", ["automatic"])).toBe("automatic");
    // …but a second service without override follows the manual salon.
    expect(effectiveBookingMode("manual", ["automatic", null])).toBe("manual");
    expect(effectiveBookingMode("automatic", ["manual", null])).toBe("manual");
    expect(effectiveBookingMode("automatic", ["automatic", null])).toBe("automatic");
    expect(effectiveBookingMode("automatic", ["automatic", "manual"])).toBe("manual");
  });

  it("checks local times against the slot grid", () => {
    expect(isOnSlotGrid("10:00", 15)).toBe(true);
    expect(isOnSlotGrid("10:45", 15)).toBe(true);
    expect(isOnSlotGrid("10:50", 15)).toBe(false);
    expect(isOnSlotGrid("10:50", 10)).toBe(true);
    expect(isOnSlotGrid("00:00", 60)).toBe(true);
    expect(() => isOnSlotGrid("24:00", 15)).toThrow(RangeError);
    expect(() => isOnSlotGrid("10:00", 0)).toThrow(RangeError);
  });
});
