import { describe, expect, it } from "vitest";
import { parsePublicEnv } from "@/lib/env";

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
};

describe("public environment validation", () => {
  it("accepts the local/CI configuration", () => {
    expect(parsePublicEnv(valid)).toEqual({
      supabaseUrl: "http://127.0.0.1:54321",
      supabasePublishableKey: "sb_publishable_test",
      siteUrl: "http://localhost:3000",
    });
  });

  it("removes trailing slashes from URLs", () => {
    const env = parsePublicEnv({
      ...valid,
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co/",
      NEXT_PUBLIC_SITE_URL: "https://salonix.example//",
    });
    expect(env.supabaseUrl).toBe("https://abc.supabase.co");
    expect(env.siteUrl).toBe("https://salonix.example");
  });

  it.each([
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_SITE_URL",
  ] as const)("rejects a missing %s and names it", (name) => {
    const source = { ...valid, [name]: undefined };
    expect(() => parsePublicEnv(source)).toThrow(name);
  });

  it.each([
    ["not a URL", "localhost:3000"],
    ["a non-http scheme", "ftp://example.com"],
    ["a javascript URL", "javascript:alert(1)"],
  ])("rejects a site URL that is %s", (_label, value) => {
    expect(() => parsePublicEnv({ ...valid, NEXT_PUBLIC_SITE_URL: value })).toThrow(
      "NEXT_PUBLIC_SITE_URL",
    );
  });

  it("rejects a blank publishable key", () => {
    expect(() => parsePublicEnv({ ...valid, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "   " })).toThrow(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    );
  });

  it("never echoes variable values in the error", () => {
    const secretLooking = "sb_publishable_should_not_leak";
    try {
      parsePublicEnv({
        ...valid,
        NEXT_PUBLIC_SITE_URL: "nope",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: secretLooking,
      });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(secretLooking);
      expect(String(error)).not.toContain("nope");
    }
  });
});
