import { describe, expect, it } from "vitest";
import { isValidationKey } from "./keys";
import { directionOf, isLocale } from "./locale";
import { profileUpdateSchema } from "./profile";
import { createSalonSchema } from "./salon";

const cityId = "7f8c0e2a-3b4d-4c5e-9f60-1a2b3c4d5e6f";
const categoryId = "0b1c2d3e-4f50-4617-8899-aabbccddeeff";

describe("U-VAL-03 profile and create-salon schemas", () => {
  it("accepts a valid salon", () => {
    const data = createSalonSchema.parse({
      name: "  Salon Atlas  ",
      audience: "unisex",
      cityId,
      categoryIds: [categoryId],
    });
    expect(data.name).toBe("Salon Atlas");
    expect(data.neighborhoodId).toBeUndefined();
  });

  it.each([
    [{ name: "A" }, "salonNameTooShort"],
    [{ name: "x".repeat(121) }, "salonNameTooLong"],
    [{ audience: "kids" }, "invalidAudience"],
    [{ cityId: "casablanca" }, "invalidCity"],
    [{ neighborhoodId: "maarif" }, "invalidNeighborhood"],
    [{ categoryIds: [] }, "invalidCategory"],
    [{ categoryIds: ["nope"] }, "invalidCategory"],
    [{ categoryIds: Array.from({ length: 6 }, () => categoryId) }, "tooManyCategories"],
  ])("rejects %o with %s", (patch, key) => {
    const result = createSalonSchema.safeParse({
      name: "Salon Atlas",
      audience: "women",
      cityId,
      categoryIds: [categoryId],
      ...patch,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(key);
    expect(isValidationKey(result.error?.issues[0]?.message)).toBe(true);
  });

  it("profile update normalises the phone and allows clearing it", () => {
    expect(
      profileUpdateSchema.parse({ fullName: "Youssef", phone: "0612345678", locale: "fr" }),
    ).toEqual({ fullName: "Youssef", phone: "+212612345678", locale: "fr" });
    expect(profileUpdateSchema.parse({ fullName: "Youssef", phone: "", locale: "en" }).phone).toBe(
      null,
    );
  });

  it("locale helpers", () => {
    expect(directionOf("ar")).toBe("rtl");
    expect(directionOf("fr")).toBe("ltr");
    expect(isLocale("en")).toBe(true);
    expect(isLocale("es")).toBe(false);
  });
});
