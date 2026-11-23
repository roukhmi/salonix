import { describe, expect, it } from "vitest";
import { parseSearchParams, searchOffset, searchParamsFromFilters } from "./search";

describe("U-DOM-05 search parameters", () => {
  it("parses a full, valid query", () => {
    const parsed = parseSearchParams(
      new URLSearchParams(
        "city=casablanca&neighborhood=maarif&category=barbershop&service=haircut&audience=men&q=  Salon   Atlas &page=3",
      ),
    );
    expect(parsed).toEqual({
      filters: {
        city: "casablanca",
        neighborhood: "maarif",
        category: "barbershop",
        service: "haircut",
        audience: "men",
        q: "Salon Atlas",
        page: 3,
      },
      invalid: [],
    });
  });

  it("drops invalid values and reports them, never throws", () => {
    const parsed = parseSearchParams({
      city: "Casa Blanca!",
      category: "<script>",
      audience: "kids",
      q: "a",
      page: "999",
      utm_source: "ad",
    });
    expect(parsed.filters).toEqual({ page: 1 });
    expect(parsed.invalid.sort()).toEqual(["audience", "category", "city", "page", "q"]);
  });

  it("requires a city for a neighborhood and normalises slugs to lower case", () => {
    expect(parseSearchParams({ neighborhood: "agdal" })).toEqual({
      filters: { page: 1 },
      invalid: ["neighborhood"],
    });
    expect(parseSearchParams({ city: "RABAT", neighborhood: "Agdal" }).filters).toEqual({
      city: "rabat",
      neighborhood: "agdal",
      page: 1,
    });
  });

  it("takes the first value of repeated parameters and ignores empty ones", () => {
    expect(parseSearchParams({ city: ["fes", "meknes"], q: "", page: "" })).toEqual({
      filters: { city: "fes", page: 1 },
      invalid: [],
    });
    expect(parseSearchParams(new URLSearchParams("page=0&page=2")).invalid).toEqual(["page"]);
  });

  it("accepts Arabic free text and rejects over-long text", () => {
    expect(parseSearchParams({ q: "صالون أطلس" }).filters.q).toBe("صالون أطلس");
    expect(parseSearchParams({ q: "x".repeat(61) }).invalid).toEqual(["q"]);
  });

  it("serialises canonically and round-trips", () => {
    const params = searchParamsFromFilters({ q: "atlas", city: "agadir", page: 1 });
    expect(params.toString()).toBe("city=agadir&q=atlas");
    expect(searchParamsFromFilters({ city: "agadir", page: 2 }).toString()).toBe(
      "city=agadir&page=2",
    );
    const filters = { city: "tanger", service: "beard", audience: "men" as const, page: 4 };
    expect(parseSearchParams(searchParamsFromFilters(filters)).filters).toEqual(filters);
  });

  it("computes offsets within the server's limits", () => {
    expect(searchOffset(1)).toBe(0);
    expect(searchOffset(3)).toBe(40);
    expect(searchOffset(50)).toBe(980);
    expect(searchOffset(500)).toBe(980);
    expect(searchOffset(0)).toBe(0);
  });
});
