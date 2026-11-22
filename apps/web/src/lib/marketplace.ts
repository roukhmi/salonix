import "server-only";
import type { ApiResult } from "@salonix/api";
import type { SearchAudience } from "@salonix/domain";
import { cache } from "react";
import type {
  MyBookingRow,
  SalonPage,
  SalonSummary,
  SearchRow,
} from "@/lib/marketplace-types";
import { callRpc } from "@/lib/rpc";
import type { SearchWindow } from "@/lib/search";
import { createClient } from "@/lib/supabase/server";

/**
 * Marketplace reads (phase-3-contracts.md §1–§3). Every call runs as the visitor (anonymous or
 * signed in) through the read-model RPCs: the web app never selects salons, staff, services or
 * media rows directly.
 */

export interface SearchArgs {
  cityId?: string;
  neighborhoodId?: string;
  salonCategory?: string;
  serviceCategory?: string;
  audience?: SearchAudience;
  query?: string;
}

export async function searchSalons(
  args: SearchArgs,
  window: SearchWindow,
): Promise<ApiResult<SearchRow[]>> {
  const supabase = await createClient();
  return callRpc<SearchRow[]>(supabase, "search_salons", {
    p_city_id: args.cityId,
    p_neighborhood_id: args.neighborhoodId,
    p_salon_category: args.salonCategory,
    p_service_category: args.serviceCategory,
    p_audience: args.audience,
    p_query: args.query,
    p_limit: window.limit,
    p_offset: window.offset,
  });
}

/** Rows of several windows, in order; the first failure wins. */
export async function searchSalonWindows(
  args: SearchArgs,
  windows: readonly SearchWindow[],
): Promise<ApiResult<{ rows: SearchRow[]; total: number }>> {
  const results = await Promise.all(windows.map((window) => searchSalons(args, window)));
  const rows: SearchRow[] = [];
  for (const result of results) {
    if (!result.ok) return result;
    rows.push(...result.data);
  }
  const total = rows.length > 0 ? Number(rows[0]!.total_count) : 0;
  return { ok: true, data: { rows, total: Number.isFinite(total) ? total : rows.length } };
}

/** The public salon page, or the owner's draft preview. Cached per request (metadata + page). */
export const getSalonPage = cache(async (slug: string): Promise<ApiResult<SalonPage>> => {
  const supabase = await createClient();
  return callRpc<SalonPage>(supabase, "get_salon_page", { p_slug: slug });
});

interface UntypedTable {
  from(table: string): {
    select(columns: string): {
      eq(
        column: string,
        value: string,
      ): {
        maybeSingle(): PromiseLike<{ data: unknown; error: { message: string } | null }>;
      };
    };
  };
}

/** Whether the signed-in user has saved this salon (RLS: own favourites only). */
export async function isFavoriteSalon(salonId: string): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data, error } = await (supabase as unknown as UntypedTable)
      .from("favorites")
      .select("salon_id")
      .eq("salon_id", salonId)
      .maybeSingle();
    if (error) {
      console.error("[favorites] lookup failed", error.message);
      return false;
    }
    return data !== null;
  } catch (error) {
    console.error("[favorites] lookup failed", error);
    return false;
  }
}

export async function myFavorites(): Promise<ApiResult<SalonSummary[]>> {
  const supabase = await createClient();
  return callRpc<SalonSummary[]>(supabase, "my_favorites");
}

export const BOOKINGS_PAGE_SIZE = 20;

export async function myBookings(
  scope: "upcoming" | "past",
  page: number,
): Promise<ApiResult<MyBookingRow[]>> {
  const supabase = await createClient();
  return callRpc<MyBookingRow[]>(supabase, "my_bookings", {
    p_scope: scope,
    // One extra row tells whether a next page exists.
    p_limit: BOOKINGS_PAGE_SIZE + 1,
    p_offset: (page - 1) * BOOKINGS_PAGE_SIZE,
  });
}
