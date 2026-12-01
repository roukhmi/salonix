import { ar } from "./ar";
import { en } from "./en";
import { fr } from "./fr";

export type SupportedLocale = "ar" | "fr" | "en";

export type Translations = typeof fr;

const dictionaries: Record<SupportedLocale, Translations> = {
  ar,
  fr,
  en,
};

let currentLocale: SupportedLocale = "fr";
const listeners = new Set<(locale: SupportedLocale) => void>();

export function getLocale(): SupportedLocale {
  return currentLocale;
}

export function isRTL(locale: SupportedLocale = currentLocale): boolean {
  return locale === "ar";
}

export function setLocale(newLocale: SupportedLocale) {
  if (newLocale === currentLocale) return;
  currentLocale = newLocale;
  for (const listener of listeners) {
    listener(newLocale);
  }
}

export function subscribeLocale(listener: (locale: SupportedLocale) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

type NestedKeyOf<ObjectType extends object> = {
  [Key in keyof ObjectType & (string | number)]: ObjectType[Key] extends object
    ? `${Key}.${NestedKeyOf<ObjectType[Key]>}`
    : `${Key}`;
}[keyof ObjectType & (string | number)];

export type TranslationKey = NestedKeyOf<Translations>;

export function t(key: TranslationKey, params?: Record<string, string | number>): string {
  const dict = dictionaries[currentLocale] || dictionaries.fr;
  const parts = key.split(".");
  let current: unknown = dict;

  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      current = undefined;
      break;
    }
  }

  if (typeof current !== "string") {
    return key;
  }

  let text = current;
  if (params) {
    for (const [paramKey, value] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${paramKey}\\}`, "g"), String(value));
    }
  }

  return text;
}
