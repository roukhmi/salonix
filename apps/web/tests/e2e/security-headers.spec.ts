import { expect, test } from "@playwright/test";

/** SEC-HDR-01: security headers on HTML responses (docs/security/phase-6-review.md §1). */
test("SEC-HDR-01 pages send the security headers and a restrictive CSP", async ({ request }) => {
  const response = await request.get("/fr");
  expect(response.status()).toBe(200);
  const headers = response.headers();

  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-powered-by"]).toBeUndefined();

  const csp = headers["content-security-policy"] ?? "";
  for (const directive of [
    "default-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ]) {
    expect(csp, `CSP must contain ${directive}`).toContain(directive);
  }
  expect(csp).not.toContain("'unsafe-eval'");
});
