import { LOCALES, VALIDATION_KEYS } from "@salonix/validation";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { CREATE_SALON_ERROR_CODES } from "@/lib/salon-errors";

type Tree = { [key: string]: string | Tree };
const CATALOGUES: Record<(typeof LOCALES)[number], Tree> = { ar, fr, en };

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

/** ICU argument names used by a message (`{email}`, `{count, plural, …}` → email, count). */
function placeholders(message: string): string[] {
  return [...message.matchAll(/\{\s*([a-zA-Z_][\w]*)\s*(?:[,}])/g)].map((m) => m[1] ?? "").sort();
}

const flat = Object.fromEntries(LOCALES.map((l) => [l, flatten(CATALOGUES[l])])) as Record<
  (typeof LOCALES)[number],
  Map<string, string>
>;

describe("U-I18N-01 message catalogues", () => {
  it("ar, fr and en have identical key sets", () => {
    const reference = [...flat.en.keys()].sort();
    for (const locale of LOCALES) {
      expect([...flat[locale].keys()].sort(), locale).toEqual(reference);
    }
  });

  it("has no empty or whitespace-only messages", () => {
    for (const locale of LOCALES) {
      for (const [key, value] of flat[locale]) {
        expect(value.trim().length, `${locale}:${key}`).toBeGreaterThan(0);
      }
    }
  });

  it("translates every validation key in every language", () => {
    for (const locale of LOCALES) {
      for (const key of VALIDATION_KEYS) {
        expect(flat[locale].get(`validation.${key}`), `${locale}: validation.${key}`).toBeTruthy();
      }
    }
  });

  it("translates every create_salon error code, plus UNKNOWN", () => {
    for (const locale of LOCALES) {
      for (const code of [...CREATE_SALON_ERROR_CODES, "UNKNOWN"]) {
        expect(
          flat[locale].get(`dashboard.createSalon.errors.${code}`),
          `${locale}:${code}`,
        ).toBeTruthy();
      }
    }
  });

  it("uses the same placeholders in every language", () => {
    for (const [key, value] of flat.en) {
      for (const locale of LOCALES) {
        expect(placeholders(flat[locale].get(key) ?? ""), `${locale}:${key}`).toEqual(
          placeholders(value),
        );
      }
    }
  });

  it("never formats numbers or dates inside messages (they go through INTL_LOCALES)", () => {
    for (const locale of LOCALES) {
      for (const [key, value] of flat[locale]) {
        expect(value, `${locale}:${key}`).not.toMatch(/\{\s*\w+\s*,\s*(number|date|time)\b/);
      }
    }
  });

  it("Arabic messages are written in Arabic script (apart from brand and language names)", () => {
    const latinAllowed = new Set([
      "common.brand",
      "common.copyright",
      "language.names.fr",
      "language.names.en",
    ]);
    for (const [key, value] of flat.ar) {
      if (latinAllowed.has(key)) continue;
      expect(value, `ar:${key}`).toMatch(/[؀-ۿ]/);
    }
  });
});
