import { DEFAULT_TIME_ZONE } from "@salonix/domain";
import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { loadMessages } from "./messages";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale, locale: explicitLocale }) => {
  // An explicit locale (getTranslations({ locale })) wins over the one from the URL.
  const requested = explicitLocale ?? (await requestLocale);
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale,
    timeZone: DEFAULT_TIME_ZONE,
    messages: await loadMessages(locale),
  };
});
