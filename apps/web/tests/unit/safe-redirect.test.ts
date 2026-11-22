import { describe, expect, it } from "vitest";
import { localizedPath, safeNextPath, safeRelativePath, stripLocale } from "@/lib/safe-redirect";

describe("safe redirect: the sign-in `next` parameter", () => {
  it.each([
    ["/fr/account", "/fr/account"],
    ["/ar/dashboard", "/ar/dashboard"],
    ["/en/dashboard?created=abc#top", "/en/dashboard?created=abc#top"],
    ["/fr", "/fr"],
    ["/fr/account/../dashboard", "/fr/dashboard"],
  ])("accepts the same-origin app path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    ["absolute URL", "https://evil.example/fr/account"],
    ["absolute http URL", "http://localhost:3000/fr/account"],
    ["protocol-relative URL", "//evil.example/fr"],
    ["backslash trick", "/\\evil.example"],
    ["double backslash", "\\\\evil.example"],
    ["tab inside the slashes", "/\t/evil.example"],
    ["newline inside the slashes", "/\n/evil.example"],
    ["leading space", " /fr/account"],
    ["javascript scheme", "javascript:alert(1)"],
    ["data scheme", "data:text/html,<script>alert(1)</script>"],
    ["encoded slash", "/%2F%2Fevil.example"],
    ["encoded backslash", "/%5Cevil.example"],
    ["dot segments escaping to a host-like path", "/fr/..//evil.example"],
    ["relative path", "fr/account"],
    ["unsupported locale", "/es/account"],
    ["no locale", "/account"],
    ["sign-in page (loop)", "/fr/sign-in"],
    ["sign-up page", "/ar/sign-up?type=business"],
    ["reset-password page", "/en/reset-password"],
    ["empty string", ""],
    ["over-long value", `/fr/${"a".repeat(600)}`],
  ])("rejects %s", (_label, input) => {
    expect(safeNextPath(input)).toBeNull();
  });

  it.each([undefined, null, 42, ["/fr/account"], { path: "/fr" }])(
    "rejects non-string input %o",
    (input) => {
      expect(safeNextPath(input)).toBeNull();
    },
  );
});

describe("safe redirect: locale switching", () => {
  it("keeps only same-origin paths", () => {
    expect(safeRelativePath("/sign-in?next=%2Ffr%2Faccount")).toBe("/sign-in?next=%2Ffr%2Faccount");
    expect(safeRelativePath("https://evil.example")).toBeNull();
    expect(safeRelativePath("//evil.example")).toBeNull();
  });

  it.each([
    ["/", "/ar"],
    ["/?type=business", "/ar?type=business"],
    ["/sign-up?type=business", "/ar/sign-up?type=business"],
    ["/account", "/ar/account"],
    ["//evil.example", "/ar"],
    ["https://evil.example/x", "/ar"],
    [undefined, "/ar"],
  ])("localizedPath(ar, %o) → %s", (input, expected) => {
    expect(localizedPath("ar", input)).toBe(expected);
  });

  it.each([
    ["/fr/sign-in?next=x", "/sign-in?next=x"],
    ["/ar", "/"],
    ["/en?x=1", "/?x=1"],
    ["/frankly", "/frankly"],
    ["/es/page", "/es/page"],
  ])("stripLocale(%s) → %s", (input, expected) => {
    expect(stripLocale(input)).toBe(expected);
  });
});
