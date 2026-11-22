import type { Messages } from "./messages";
import type { routing } from "./routing";

// Type-safe locales and message keys across the app.
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: Messages;
  }
}
