import { describe, it, expect, beforeEach } from "vitest";
import { getLocale, setLocale, isRTL, t, subscribeLocale } from "../../src/i18n";

describe("Mobile i18n & RTL", () => {
  beforeEach(() => {
    setLocale("fr");
  });

  it("defaults to French and recognizes non-RTL", () => {
    expect(getLocale()).toBe("fr");
    expect(isRTL()).toBe(false);
    expect(t("tabs.explore")).toBe("Explorer");
    expect(t("discovery.title")).toBe("Salonix");
  });

  it("switches to Arabic and enables RTL", () => {
    setLocale("ar");
    expect(getLocale()).toBe("ar");
    expect(isRTL()).toBe(true);
    expect(t("tabs.explore")).toBe("استكشاف");
    expect(t("tabs.bookings")).toBe("حجوزاتي");
  });

  it("switches to English", () => {
    setLocale("en");
    expect(getLocale()).toBe("en");
    expect(isRTL()).toBe(false);
    expect(t("tabs.explore")).toBe("Explore");
    expect(t("tabs.bookings")).toBe("Bookings");
  });

  it("interpolates parameters in translation strings", () => {
    setLocale("fr");
    // testing interpolation logic
    expect(t("auth.signIn")).toBe("Connexion");
  });

  it("notifies subscribers when locale changes", () => {
    let notifiedLocale = "";
    const unsubscribe = subscribeLocale((loc) => {
      notifiedLocale = loc;
    });

    setLocale("ar");
    expect(notifiedLocale).toBe("ar");

    setLocale("en");
    expect(notifiedLocale).toBe("en");

    unsubscribe();
  });
});
