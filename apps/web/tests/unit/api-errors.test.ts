import { API_ERROR_CODES } from "@salonix/api";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

const catalogues = { ar, fr, en } as const;

describe("U-ERR-01 every RPC error code is translated", () => {
  for (const [locale, messages] of Object.entries(catalogues)) {
    it(`${locale}: apiErrors covers every code plus UNKNOWN, with no extras`, () => {
      const translated = messages.apiErrors as Record<string, string>;
      expect(Object.keys(translated).sort()).toEqual([...API_ERROR_CODES, "UNKNOWN"].sort());
      for (const [code, text] of Object.entries(translated)) {
        expect(text.trim(), `${locale}.apiErrors.${code}`).not.toBe("");
      }
    });
  }

  it("the three languages use different text (no copied catalogue)", () => {
    expect(ar.apiErrors.SLOT_UNAVAILABLE).not.toBe(fr.apiErrors.SLOT_UNAVAILABLE);
    expect(fr.apiErrors.SLOT_UNAVAILABLE).not.toBe(en.apiErrors.SLOT_UNAVAILABLE);
  });
});
