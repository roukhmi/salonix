import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "./env";

/**
 * Test-only Supabase helpers. The secret key is used here to prepare data (confirmed users)
 * and to check results; it is never imported by application code.
 */
const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;

export function adminClient(): SupabaseClient {
  return createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("SUPABASE_SECRET_KEY"),
    noSession,
  );
}

export function publicClient(): SupabaseClient {
  return createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    noSession,
  );
}

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let counter = 0;

/**
 * Unique address per test (`e2e+<run>-<n>@salonix.test`, as in the test plan). If Supabase Auth
 * ever rejects the domain, change it here only.
 */
export function uniqueEmail(): string {
  counter += 1;
  return `e2e+${RUN}-${counter}@salonix.test`;
}

export const TEST_PASSWORD = "Salonix-e2e-2026!";

export interface TestUser {
  id: string;
  email: string;
  password: string;
}

/** A confirmed account created through the Admin API (the sign-up trigger creates the profile). */
export async function createConfirmedUser(options: {
  accountType: "customer" | "business";
  locale?: "ar" | "fr" | "en";
  fullName?: string;
}): Promise<TestUser> {
  const email = uniqueEmail();
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
    user_metadata: {
      full_name: options.fullName ?? "Test E2E",
      locale: options.locale ?? "fr",
      account_type: options.accountType,
    },
  });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
  return { id: data.user.id, email, password: TEST_PASSWORD };
}

/** A Supabase client signed in as `user` (RLS applies), for RPCs a test needs as setup. */
export async function clientAs(user: TestUser): Promise<SupabaseClient> {
  const client = publicClient();
  const { error } = await client.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error) throw new Error(`signIn failed: ${error.message}`);
  return client;
}

/** All auth users with this email (Admin API). */
export async function usersWithEmail(email: string): Promise<string[]> {
  const ids: string[] = [];
  for (let page = 1; page < 50; page += 1) {
    const { data, error } = await adminClient().auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    for (const user of data.users) {
      if (user.email?.toLowerCase() === email.toLowerCase()) ids.push(user.id);
    }
    if (data.users.length < 200) break;
  }
  return ids;
}

export async function profileOf(userId: string) {
  const { data, error } = await adminClient()
    .from("profiles")
    .select("full_name, phone, locale, account_type")
    .eq("id", userId)
    .single();
  if (error) throw new Error(`profile query failed: ${error.message}`);
  return data as { full_name: string; phone: string | null; locale: string; account_type: string };
}

export interface Reference {
  cityId: string;
  cityName: Record<"ar" | "fr" | "en", string>;
  categoryIds: string[];
  categoryNames: Array<Record<"ar" | "fr" | "en", string>>;
}

/** An active city and two salon categories from the reference data shipped in migrations. */
export async function referenceData(): Promise<Reference> {
  const client = publicClient();
  const [cities, categories] = await Promise.all([
    client.from("cities").select("id, name_ar, name_fr, name_en").limit(1),
    client
      .from("salon_categories")
      .select("id, name_ar, name_fr, name_en")
      .order("sort_order")
      .limit(2),
  ]);
  const city = cities.data?.[0];
  if (cities.error || !city) throw new Error(`no city: ${cities.error?.message}`);
  if (categories.error || !categories.data?.length) {
    throw new Error(`no salon category: ${categories.error?.message}`);
  }
  return {
    cityId: city.id,
    cityName: { ar: city.name_ar, fr: city.name_fr, en: city.name_en },
    categoryIds: categories.data.map((c) => c.id as string),
    categoryNames: categories.data.map((c) => ({ ar: c.name_ar, fr: c.name_fr, en: c.name_en })),
  };
}

/** Makes `user` the owner of a new draft salon through the real RPC. */
export async function createSalonAs(user: TestUser, name: string): Promise<string> {
  const ref = await referenceData();
  const client = await clientAs(user);
  const { data, error } = await client.rpc("create_salon", {
    p_name: name,
    p_audience: "unisex",
    p_city_id: ref.cityId,
    p_category_ids: ref.categoryIds.slice(0, 1),
    p_neighborhood_id: null,
  });
  if (error) throw new Error(`create_salon failed: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as { id: string };
  return row.id;
}

/** Inserts a service into the salon's catalogue (service role, bypasses RLS). */
export async function createServiceForSalon(
  salonId: string,
  opts: {
    name?: string;
    priceMinor?: number;
    durationMinutes?: number;
    bookingMode?: "automatic" | "manual";
  },
): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("services")
    .insert({
      salon_id: salonId,
      category_id: null,
      name: opts.name ?? "Coupe E2E",
      description: null,
      price_type: "fixed",
      price_minor: opts.priceMinor ?? 25000,
      currency: "MAD",
      duration_minutes: opts.durationMinutes ?? 30,
      buffer_minutes: 0,
      booking_mode_override: opts.bookingMode ?? null,
      is_active: true,
    })
    .select("id")
    .single();
  if (error) throw new Error(`create service failed: ${error.message}`);
  return (data as { id: string }).id;
}

/** Inserts a staff member into the salon (service role, bypasses RLS). */
export async function createStaffForSalon(
  salonId: string,
  opts: { name?: string },
): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("staff")
    .insert({
      salon_id: salonId,
      user_id: null,
      display_name: opts.name ?? "Amal E2E",
      bio: null,
      avatar_path: null,
      is_bookable: true,
      is_active: true,
    })
    .select("id")
    .single();
  if (error) throw new Error(`create staff failed: ${error.message}`);
  return (data as { id: string }).id;
}

/** Links a staff member to a service (service role, bypasses RLS). */
export async function assignStaffToService(salonId: string, staffId: string, serviceId: string) {
  const admin = adminClient();
  const { error } = await admin.from("staff_services").insert({
    salon_id: salonId,
    staff_id: staffId,
    service_id: serviceId,
  });
  if (error) throw new Error(`assign staff to service failed: ${error.message}`);
}

/**
 * Moves the salon's only booking so that it started two hours ago (service role). The booking
 * engine allows "completed" and "no_show" only once an appointment has started.
 */
export async function moveBookingToPast(salonId: string) {
  const admin = adminClient();
  const { data, error } = await admin
    .from("bookings")
    .select("id,start_at,end_at,blocked_until")
    .eq("salon_id", salonId)
    .single();
  if (error || !data) throw new Error(`load booking failed: ${error?.message ?? "none"}`);
  const shift = Date.parse(data.start_at) - (Date.now() - 2 * 60 * 60 * 1000);
  const moved = (value: string) => new Date(Date.parse(value) - shift).toISOString();
  const { error: updateError } = await admin
    .from("bookings")
    .update({
      start_at: moved(data.start_at),
      end_at: moved(data.end_at),
      blocked_until: moved(data.blocked_until),
    })
    .eq("id", data.id);
  if (updateError) throw new Error(`move booking failed: ${updateError.message}`);
}

/** Sets salon opening hours (08:00-20:00, every weekday) so availability slots exist (service role). */
export async function createSalonHours(salonId: string) {
  const admin = adminClient();
  const rows = [];
  for (let weekday = 1; weekday <= 7; weekday += 1) {
    rows.push({
      salon_id: salonId,
      weekday,
      opens_at: "08:00:00",
      closes_at: "20:00:00",
    });
  }
  const { error } = await admin.from("salon_hours").insert(rows);
  if (error) throw new Error(`create salon hours failed: ${error.message}`);
}
