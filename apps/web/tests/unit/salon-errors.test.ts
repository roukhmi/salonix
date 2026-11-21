import { describe, expect, it } from "vitest";
import {
  CREATE_SALON_ERROR_CODES,
  createSalonFailureFrom,
  isCreateSalonErrorKey,
} from "@/lib/salon-errors";

describe("create_salon error mapping", () => {
  it("covers exactly the documented RPC codes", () => {
    expect([...CREATE_SALON_ERROR_CODES].sort()).toEqual(
      [
        "INVALID_CATEGORY",
        "INVALID_CITY",
        "INVALID_NAME",
        "INVALID_NEIGHBORHOOD",
        "NOT_AUTHORIZED",
        "SALON_LIMIT_REACHED",
      ].sort(),
    );
  });

  it.each([
    ["INVALID_NAME", { key: "INVALID_NAME", field: "name" }],
    ["INVALID_CITY", { key: "INVALID_CITY", field: "cityId" }],
    ["INVALID_CATEGORY", { key: "INVALID_CATEGORY", field: "categoryIds" }],
    ["INVALID_NEIGHBORHOOD", { key: "INVALID_NEIGHBORHOOD" }],
    ["NOT_AUTHORIZED", { key: "NOT_AUTHORIZED" }],
    ["SALON_LIMIT_REACHED", { key: "SALON_LIMIT_REACHED" }],
  ])("maps %s to its message and field", (code, expected) => {
    expect(createSalonFailureFrom({ message: code })).toEqual(expected);
  });

  it("tolerates surrounding whitespace in the message", () => {
    expect(createSalonFailureFrom({ message: " SALON_LIMIT_REACHED\n" })).toEqual({
      key: "SALON_LIMIT_REACHED",
    });
  });

  it.each([
    ["an unknown code", { message: "SOMETHING_ELSE" }],
    ["a raw Postgres message", { message: 'duplicate key value violates unique constraint "x"' }],
    ["a lowercase code", { message: "invalid_name" }],
    ["an empty message", { message: "" }],
    ["a null message", { message: null }],
    ["no error object", null],
    ["undefined", undefined],
  ])("maps %s to the generic UNKNOWN message", (_label, error) => {
    expect(createSalonFailureFrom(error)).toEqual({ key: "UNKNOWN" });
  });

  it("recognises translatable keys", () => {
    expect(isCreateSalonErrorKey("INVALID_CITY")).toBe(true);
    expect(isCreateSalonErrorKey("UNKNOWN")).toBe(true);
    expect(isCreateSalonErrorKey("required")).toBe(false);
  });
});
