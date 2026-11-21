import { describe, expect, it } from "vitest";
import { moroccanPhoneSchema, normalizeMoroccanPhone, optionalMoroccanPhoneSchema } from "./phone";

describe("U-VAL-01 Moroccan phone normalisation", () => {
  it.each([
    ["0612345678", "+212612345678"],
    ["06 12 34 56 78", "+212612345678"],
    ["06.12.34.56.78", "+212612345678"],
    ["06-12-34-56-78", "+212612345678"],
    ["0712345678", "+212712345678"],
    ["0522123456", "+212522123456"],
    ["0808123456", "+212808123456"],
    ["+212612345678", "+212612345678"],
    ["+212 6 12 34 56 78", "+212612345678"],
    ["00212612345678", "+212612345678"],
    ["212612345678", "+212612345678"],
    ["+2120612345678", "+212612345678"],
    ["(+212) 612-345-678", "+212612345678"],
    ["  0612345678  ", "+212612345678"],
  ])("normalises %s", (input, expected) => {
    expect(normalizeMoroccanPhone(input)).toBe(expected);
  });

  it.each([
    "",
    "06123",
    "061234567890",
    "0412345678",
    "0912345678",
    "+33612345678",
    "0033612345678",
    "06123456ab",
    "+212 4 12 34 56 78",
  ])("rejects %s", (input) => {
    expect(normalizeMoroccanPhone(input)).toBeNull();
  });

  it("schema outputs E.164 and reports message keys", () => {
    expect(moroccanPhoneSchema.parse("06 12 34 56 78")).toBe("+212612345678");

    const invalid = moroccanPhoneSchema.safeParse("12345");
    expect(invalid.success).toBe(false);
    expect(invalid.error?.issues[0]?.message).toBe("invalidPhone");

    const empty = moroccanPhoneSchema.safeParse("  ");
    expect(empty.error?.issues[0]?.message).toBe("required");
  });

  it("optional schema turns empty input into null", () => {
    expect(optionalMoroccanPhoneSchema.parse("")).toBeNull();
    expect(optionalMoroccanPhoneSchema.parse("   ")).toBeNull();
    expect(optionalMoroccanPhoneSchema.parse("0712345678")).toBe("+212712345678");
    expect(optionalMoroccanPhoneSchema.safeParse("07").error?.issues[0]?.message).toBe(
      "invalidPhone",
    );
  });
});
