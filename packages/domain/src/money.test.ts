import { describe, expect, it } from "vitest";
import { formatMoney } from "./money";

const NBSP = String.fromCharCode(0xa0);

describe("U-DOM-03 price display", () => {
  it("shows whole dirhams without decimals", () => {
    expect(formatMoney(15000, "fr")).toBe(`150${NBSP}DH`);
    expect(formatMoney(15000, "en")).toBe(`150${NBSP}DH`);
    expect(formatMoney(15000, "ar")).toBe(`150${NBSP}درهم`);
  });

  it("shows centimes with two decimals in the locale's format", () => {
    expect(formatMoney(14950, "fr")).toBe(`149,50${NBSP}DH`);
    expect(formatMoney(14950, "en")).toBe(`149.50${NBSP}DH`);
  });

  it("uses Latin digits in Arabic (Moroccan usage)", () => {
    expect(formatMoney(25000, "ar")).toBe(`250${NBSP}درهم`);
    expect(formatMoney(14950, "ar")).toMatch(new RegExp(`^149[.,]50${NBSP}درهم$`));
  });

  it("groups thousands with Moroccan conventions", () => {
    expect(formatMoney(150000, "fr")).toBe(`1.500${NBSP}DH`); // fr-MA uses a dot
    expect(formatMoney(150000, "en")).toBe(`1,500${NBSP}DH`);
  });

  it("formats zero (free service)", () => {
    expect(formatMoney(0, "fr")).toBe(`0${NBSP}DH`);
  });

  it("falls back to the ISO code for other currencies", () => {
    expect(formatMoney(1000, "en", "EUR")).toBe(`10${NBSP}EUR`);
  });

  it("rejects non-integer or negative minor units", () => {
    expect(() => formatMoney(10.5, "fr")).toThrow(RangeError);
    expect(() => formatMoney(-100, "fr")).toThrow(RangeError);
  });
});
