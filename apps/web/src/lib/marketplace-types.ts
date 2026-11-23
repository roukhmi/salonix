/**
 * Shapes of the Phase 3 read-model RPCs (docs/database/phase-3-contracts.md §1–§3). The generated
 * database types catch up when the backend migrations land; until then these contract types are
 * the single description the web app relies on.
 */
import type { Locale } from "@salonix/validation";

export type Audience = "men" | "women" | "unisex";
export type PriceType = "fixed" | "starting_at" | "on_request";
export type BookingMode = "automatic" | "manual";
export type BookingStatus =
  | "pending"
  | "confirmed"
  | "rejected"
  | "cancelled"
  | "completed"
  | "no_show"
  | "expired";

export interface Trilingual {
  name_ar: string;
  name_fr: string;
  name_en: string;
}

/** A salon as listed by `search_salons` and `my_favorites`. */
export interface SalonSummary {
  id: string;
  slug: string;
  name: string;
  audience: Audience;
  city_id: string;
  city_slug: string;
  city_name_ar: string;
  city_name_fr: string;
  city_name_en: string;
  neighborhood_name_ar: string | null;
  neighborhood_name_fr: string | null;
  neighborhood_name_en: string | null;
  logo_path: string | null;
  cover_path: string | null;
  is_verified: boolean;
  /** PostgREST sends `numeric` as a JSON number; strings are accepted defensively. */
  rating_avg: number | string | null;
  rating_count: number;
  min_price_minor: number | null;
  category_slugs: string[] | null;
}

export interface SearchRow extends SalonSummary {
  total_count: number | string;
}

export interface NamedRef extends Trilingual {
  slug: string;
}

export interface SalonPageSalon {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  status: "draft" | "published" | "suspended";
  audience: Audience;
  address_line: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  whatsapp: string | null;
  logo_path: string | null;
  cover_path: string | null;
  is_verified: boolean;
  rating_avg: number | string | null;
  rating_count: number;
  booking_mode: BookingMode;
  cancellation_cutoff_minutes: number;
  timezone: string;
  city: (NamedRef & { id: string }) | null;
  neighborhood: (NamedRef & { id?: string }) | null;
  categories: NamedRef[] | null;
}

export interface SalonPageService {
  id: string;
  name: string;
  description: string | null;
  category: NamedRef | null;
  price_type: PriceType;
  price_minor: number | null;
  currency: string;
  duration_minutes: number;
  booking_mode: BookingMode;
  staff_ids: string[];
}

export interface SalonPageStaff {
  id: string;
  display_name: string;
  bio: string | null;
  avatar_path: string | null;
}

export interface SalonPageReview {
  id: string;
  rating: number;
  comment: string | null;
  reviewer_name: string | null;
  created_at: string;
  salon_reply: string | null;
  salon_replied_at: string | null;
}

export interface SalonPage {
  salon: SalonPageSalon;
  hours: { weekday: number; opens_at: string; closes_at: string }[] | null;
  services: SalonPageService[] | null;
  staff: SalonPageStaff[] | null;
  gallery: { path: string; width: number | null; height: number | null }[] | null;
  reviews: SalonPageReview[] | null;
}

export interface MyBookingRow {
  id: string;
  status: BookingStatus;
  start_at: string;
  end_at: string;
  /** `YYYY-MM-DDTHH:MM` in the salon's time zone, computed by Postgres. */
  start_local: string;
  salon_id: string;
  salon_name: string;
  salon_slug: string;
  salon_published: boolean;
  staff_display_name: string | null;
  services: string[] | null;
  total_price_minor: number | null;
  currency: string;
  customer_note: string | null;
  cancellation_reason: string | null;
  can_cancel: boolean;
  can_review: boolean;
  review_id: string | null;
  created_at: string;
}

/** The name of a trilingual row in the active language. */
export function nameIn(row: Trilingual, locale: Locale): string {
  return row[`name_${locale}`];
}

/** City (and neighbourhood) of a listed salon in the active language. */
export function locationOf(row: SalonSummary, locale: Locale): string[] {
  const city = row[`city_name_${locale}`];
  const neighborhood = row[`neighborhood_name_${locale}`];
  return neighborhood ? [neighborhood, city] : [city];
}

/** `rating_avg` as a number, or null before the first review. */
export function ratingValue(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}
