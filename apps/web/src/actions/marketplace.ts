"use server";

import type { ApiFailureCode } from "@salonix/api";
import {
  SEARCH_MAX_PAGE,
  SEARCH_PAGE_SIZE,
  searchOffset,
  searchParamsFromFilters,
} from "@salonix/domain";
import { DEFAULT_LOCALE, isLocale } from "@salonix/validation";
import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/booking-selection";
import { searchSalons } from "@/lib/marketplace";
import type { SearchRow } from "@/lib/marketplace-types";
import { resolveSearch } from "@/lib/search-server";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/lib/viewer";

function record(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
}

export type LoadMoreResult = { ok: true; rows: SearchRow[] } | { ok: false; code: ApiFailureCode };

/**
 * One more page of search results ("load more", MKT-10). The filters are re-read from the same
 * URL parameters as the page, so the server never trusts resolved ids from the browser.
 */
export async function loadMoreSalonsAction(input: unknown): Promise<LoadMoreResult> {
  const raw = record(input);
  const locale = isLocale(raw.locale) ? raw.locale : DEFAULT_LOCALE;
  const page = typeof raw.page === "number" && Number.isInteger(raw.page) ? raw.page : 0;
  if (page < 2 || page > SEARCH_MAX_PAGE || typeof raw.query !== "string") {
    return { ok: false, code: "INVALID_FILTER" };
  }
  const resolved = await resolveSearch(locale, new URLSearchParams(raw.query));
  if (!resolved) return { ok: false, code: "UNKNOWN" };
  // Same canonical filters as the page that asked (dropped parameters stay dropped).
  if (searchParamsFromFilters({ ...resolved.filters, page: 1 }).toString() !== raw.query) {
    return { ok: false, code: "INVALID_FILTER" };
  }
  const result = await searchSalons(resolved.args, {
    offset: searchOffset(page),
    limit: SEARCH_PAGE_SIZE,
  });
  return result.ok ? { ok: true, rows: result.data } : { ok: false, code: result.code };
}

export type FavoriteResult = { ok: true; favorite: boolean } | { ok: false; code: ApiFailureCode };

interface FavoritesTable {
  from(table: "favorites"): {
    insert(row: {
      salon_id: string;
    }): PromiseLike<{ error: { code?: string; message: string } | null }>;
    delete(): {
      eq(
        column: "salon_id",
        value: string,
      ): PromiseLike<{ error: { code?: string; message: string } | null }>;
    };
  };
}

/**
 * Saves or removes a favourite salon (MKT-08/09). The row's `user_id` defaults to `auth.uid()`
 * in the database and RLS only allows the caller's own rows and published salons.
 */
export async function setFavoriteAction(input: unknown): Promise<FavoriteResult> {
  const raw = record(input);
  const locale = isLocale(raw.locale) ? raw.locale : DEFAULT_LOCALE;
  if (!isUuid(raw.salonId) || typeof raw.favorite !== "boolean") {
    return { ok: false, code: "UNKNOWN" };
  }
  const supabase = await createClient();
  if (!(await currentUserId(supabase))) return { ok: false, code: "NOT_AUTHORIZED" };

  const table = (supabase as unknown as FavoritesTable).from("favorites");
  const { error } = raw.favorite
    ? await table.insert({ salon_id: raw.salonId })
    : await table.delete().eq("salon_id", raw.salonId);
  // Already saved (double click, second tab): the wanted state is reached.
  if (error && error.code !== "23505") {
    console.error("[favorites] update failed", error.code, error.message);
    return { ok: false, code: error.code === "42501" ? "NOT_AUTHORIZED" : "UNKNOWN" };
  }
  revalidatePath(`/${locale}/favorites`);
  return { ok: true, favorite: raw.favorite };
}
