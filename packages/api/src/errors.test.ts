import { describe, expect, it } from "vitest";
import { API_ERROR_CODES, API_ERROR_STATUS, apiErrorCode, isApiErrorCode } from "./errors";

describe("U-ERR-01 RPC error codes", () => {
  it("lists every code from the booking engine and contracts with its HTTP status", () => {
    expect(API_ERROR_CODES).toHaveLength(45);
    expect(API_ERROR_STATUS.SLOT_UNAVAILABLE).toBe(409);
    expect(API_ERROR_STATUS.NOT_FOUND).toBe(404);
    expect(API_ERROR_STATUS.TOO_MANY_PENDING).toBe(429);
    expect(API_ERROR_STATUS.SALON_INCOMPLETE).toBe(422);
    expect(API_ERROR_STATUS.INVITATION_UNAVAILABLE).toBe(404);
    expect(API_ERROR_STATUS.MEMBER_EXISTS).toBe(409);
    expect(API_ERROR_STATUS.INVALID_CALENDAR_RANGE).toBe(422);
    expect(API_ERROR_STATUS.INVALID_CLIENT_QUERY).toBe(422);
    expect(API_ERROR_STATUS.INVALID_STATS_RANGE).toBe(422);
    expect(API_ERROR_STATUS.ALREADY_REPORTED).toBe(409);
    expect(API_ERROR_STATUS.CANNOT_CHANGE_OWN_ROLE).toBe(409);
    for (const status of Object.values(API_ERROR_STATUS)) {
      expect([403, 404, 409, 422, 429]).toContain(status);
    }
  });

  it("maps the RPC message to its code", () => {
    expect(apiErrorCode({ message: "SLOT_UNAVAILABLE", code: "PT409" })).toBe("SLOT_UNAVAILABLE");
    expect(apiErrorCode({ message: " BOOKING_EXPIRED ", code: "PT409" })).toBe("BOOKING_EXPIRED");
    expect(apiErrorCode({ message: "INVITATION_UNAVAILABLE", code: "PT404" })).toBe(
      "INVITATION_UNAVAILABLE",
    );
    expect(apiErrorCode({ message: "INVALID_CALENDAR_RANGE", code: "PT422" })).toBe(
      "INVALID_CALENDAR_RANGE",
    );
  });

  it("treats missing grants as NOT_AUTHORIZED and everything else as UNKNOWN", () => {
    expect(apiErrorCode({ message: "permission denied for function x", code: "42501" })).toBe(
      "NOT_AUTHORIZED",
    );
    expect(apiErrorCode({ message: "duplicate key value", code: "23505" })).toBe("UNKNOWN");
    expect(apiErrorCode({ message: "slot_unavailable" })).toBe("UNKNOWN");
    expect(apiErrorCode(null)).toBe("UNKNOWN");
    expect(apiErrorCode(undefined)).toBe("UNKNOWN");
  });

  it("does not accept inherited object keys as codes", () => {
    expect(isApiErrorCode("toString")).toBe(false);
    expect(isApiErrorCode("constructor")).toBe(false);
    expect(isApiErrorCode(42)).toBe(false);
  });
});
