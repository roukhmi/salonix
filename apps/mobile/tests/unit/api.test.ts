import { describe, it, expect, vi, beforeEach } from "vitest";

// Module-level mock so supabase.rpc is a vi.fn() with no type constraints on mockResolvedValueOnce
vi.mock("../../src/lib/supabase", () => ({
  supabase: {
    rpc: vi.fn(),
    auth: { getSession: vi.fn(), onAuthStateChange: vi.fn() },
  },
}));

import { mobileApi } from "../../src/services/api";
import { supabase } from "../../src/lib/supabase";

describe("Mobile API Service", () => {
  beforeEach(() => {
    vi.mocked(supabase.rpc).mockReset();
  });

  it("calls search_salons RPC with expected default parameters", async () => {
    const mockData = [
      {
        id: "salon-1",
        slug: "salon-atlas",
        name: "Salon Atlas",
        cover_path: "",
        logo_path: "",
        rating_avg: 4.8,
        rating_count: 12,
        min_price_minor: 10000,
        city_name_ar: "الدار البيضاء",
        city_name_fr: "Casablanca",
        city_name_en: "Casablanca",
        neighborhood_name_ar: "المعاريف",
        neighborhood_name_fr: "Maârif",
        neighborhood_name_en: "Maarif",
        city_id: "city-1",
        city_slug: "casablanca",
        audience: "unisex",
        category_slugs: ["hair-salon"],
        is_verified: true,
        total_count: 1,
      },
    ];

    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: mockData,
      error: null,
      count: null,
      status: 200,
      statusText: "OK",
      success: true,
    });

    const result = await mobileApi.searchSalons({ query: "Atlas", limit: 10 });
    expect(result).toHaveLength(1);
    expect(result[0]!.name).toBe("Salon Atlas");
    expect(supabase.rpc).toHaveBeenCalledWith("search_salons", {
      p_query: "Atlas",
      p_city_id: undefined,
      p_salon_category: undefined,
      p_audience: undefined,
      p_limit: 10,
      p_offset: 0,
    });
  });

  it("creates booking with marketplace_mobile source", async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: { id: "booking-99" },
      error: null,
      count: null,
      status: 200,
      statusText: "OK",
      success: true,
    });

    const bookingParams = {
      salonId: "salon-1",
      serviceIds: ["srv-1"],
      startAt: "2026-11-25T10:00:00.000Z",
      staffId: "stf-1",
      customerNote: "Coupe classique",
      idempotencyKey: "idem-123",
    };

    const res = await mobileApi.createBooking(bookingParams);
    expect(res).toEqual({ id: "booking-99" });
    expect(supabase.rpc).toHaveBeenCalledWith("create_booking", {
      p_salon_id: "salon-1",
      p_service_ids: ["srv-1"],
      p_start_at: "2026-11-25T10:00:00.000Z",
      p_staff_id: "stf-1",
      p_customer_note: "Coupe classique",
      p_idempotency_key: "idem-123",
      p_source: "marketplace_mobile",
    });
  });
});
