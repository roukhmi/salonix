import type { Database } from "@salonix/types";
import { supabase } from "../lib/supabase";

export type SalonSearchResult = Database["public"]["Functions"]["search_salons"]["Returns"][number];
export type MyBooking = Database["public"]["Functions"]["my_bookings"]["Returns"][number];
export type FavoriteSalon = Database["public"]["Functions"]["my_favorites"]["Returns"][number];
export type AvailableSlot =
  Database["public"]["Functions"]["get_available_slots"]["Returns"][number];

export interface SearchSalonsParams {
  query?: string;
  cityId?: string;
  categorySlug?: string;
  audience?: Database["public"]["Enums"]["salon_audience"];
  limit?: number;
  offset?: number;
}

export interface CreateBookingParams {
  salonId: string;
  serviceIds: string[];
  startAt: string;
  staffId?: string;
  customerNote?: string;
  idempotencyKey?: string;
}

export const mobileApi = {
  async searchSalons(params: SearchSalonsParams = {}): Promise<SalonSearchResult[]> {
    const { data, error } = await supabase.rpc("search_salons", {
      p_query: params.query || undefined,
      p_city_id: params.cityId || undefined,
      p_salon_category: params.categorySlug || undefined,
      p_audience: params.audience || undefined,
      p_limit: params.limit ?? 20,
      p_offset: params.offset ?? 0,
    });
    if (error) throw error;
    return data ?? [];
  },

  async getSalonPage(slug: string) {
    const { data, error } = await supabase.rpc("get_salon_page", { p_slug: slug });
    if (error) throw error;
    return data;
  },

  async getAvailableDates(params: {
    salonId: string;
    serviceIds: string[];
    fromDate: string;
    days?: number;
    staffId?: string;
  }): Promise<string[]> {
    const { data, error } = await supabase.rpc("get_available_dates", {
      p_salon_id: params.salonId,
      p_service_ids: params.serviceIds,
      p_from: params.fromDate,
      p_days: params.days ?? 14,
      p_staff_id: params.staffId || undefined,
    });
    if (error) throw error;
    return data ?? [];
  },

  async getAvailableSlots(params: {
    salonId: string;
    serviceIds: string[];
    localDate: string;
    staffId?: string;
  }): Promise<AvailableSlot[]> {
    const { data, error } = await supabase.rpc("get_available_slots", {
      p_salon_id: params.salonId,
      p_service_ids: params.serviceIds,
      p_local_date: params.localDate,
      p_staff_id: params.staffId || undefined,
    });
    if (error) throw error;
    return data ?? [];
  },

  async createBooking(params: CreateBookingParams) {
    const { data, error } = await supabase.rpc("create_booking", {
      p_salon_id: params.salonId,
      p_service_ids: params.serviceIds,
      p_start_at: params.startAt,
      p_staff_id: params.staffId || undefined,
      p_customer_note: params.customerNote || undefined,
      p_idempotency_key: params.idempotencyKey || undefined,
      p_source: "marketplace_mobile",
    });
    if (error) throw error;
    return data;
  },

  async getMyBookings(
    scope: "upcoming" | "past" | "all" = "upcoming",
    limit = 20,
    offset = 0,
  ): Promise<MyBooking[]> {
    const { data, error } = await supabase.rpc("my_bookings", {
      p_scope: scope,
      p_limit: limit,
      p_offset: offset,
    });
    if (error) throw error;
    return data ?? [];
  },

  async cancelBooking(bookingId: string, reason?: string) {
    const { data, error } = await supabase.rpc("transition_booking", {
      p_booking_id: bookingId,
      p_to_status: "cancelled",
      p_reason: reason || undefined,
    });
    if (error) throw error;
    return data;
  },

  async getMyFavorites(): Promise<FavoriteSalon[]> {
    const { data, error } = await supabase.rpc("my_favorites");
    if (error) throw error;
    return data ?? [];
  },

  async toggleFavorite(salonId: string, shouldBeFavorite: boolean): Promise<void> {
    if (shouldBeFavorite) {
      const { error } = await supabase.from("favorites").insert({ salon_id: salonId });
      if (error && error.code !== "23505") throw error; // ignore duplicate key
    } else {
      const { error } = await supabase.from("favorites").delete().eq("salon_id", salonId);
      if (error) throw error;
    }
  },

  async registerPushToken(token: string, platform: "ios" | "android"): Promise<void> {
    const { error } = await supabase.from("push_tokens").upsert(
      {
        token,
        platform,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "token" },
    );
    if (error) throw error;
  },

  async getCities() {
    const { data, error } = await supabase
      .from("cities")
      .select("id, slug, name_ar, name_fr, name_en")
      .eq("is_active", true)
      .order("sort_order");
    if (error) throw error;
    return data ?? [];
  },

  async getCategories() {
    const { data, error } = await supabase
      .from("salon_categories")
      .select("id, slug, name_ar, name_fr, name_en")
      .eq("is_active", true)
      .order("sort_order");
    if (error) throw error;
    return data ?? [];
  },
};
