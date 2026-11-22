import { describe, expect, it } from "vitest";
import { publicMediaUrl } from "./media";

describe("U-API-02 public media URLs", () => {
  const base = "http://127.0.0.1:54321";

  it("builds the public Storage URL with encoded segments", () => {
    expect(publicMediaUrl(base, "abc/logo/photo 1.webp")).toBe(
      "http://127.0.0.1:54321/storage/v1/object/public/salon-public/abc/logo/photo%201.webp",
    );
    expect(publicMediaUrl(`${base}/`, "/abc//cover/x.jpg")).toBe(
      "http://127.0.0.1:54321/storage/v1/object/public/salon-public/abc/cover/x.jpg",
    );
  });

  it("returns null for missing or traversal paths", () => {
    expect(publicMediaUrl(base, null)).toBeNull();
    expect(publicMediaUrl(base, "")).toBeNull();
    expect(publicMediaUrl(base, "abc/../secret.jpg")).toBeNull();
  });
});
