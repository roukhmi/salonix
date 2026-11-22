import type { Locale } from "@salonix/validation";
import type en from "../../messages/en.json";

export type Messages = typeof en;

/** Loads one catalogue; each locale is a separate chunk. */
export async function loadMessages(locale: Locale): Promise<Messages> {
  switch (locale) {
    case "ar":
      return (await import("../../messages/ar.json")).default;
    case "fr":
      return (await import("../../messages/fr.json")).default;
    case "en":
      return (await import("../../messages/en.json")).default;
  }
}
