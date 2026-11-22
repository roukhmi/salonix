import type { Database } from "@salonix/types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "./env";

export type Client = SupabaseClient<Database>;
type Locale = Database["public"]["Enums"]["app_locale"];
type AccountType = Database["public"]["Enums"]["account_type"];
type Audience = Database["public"]["Enums"]["salon_audience"];
export type SalonRow = Database["public"]["Tables"]["salons"]["Row"];

const clientOptions = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
} as const;

/** Trusted test-setup client (secret key, bypasses RLS). Never used for the operation under test. */
export function adminClient(): Client {
  const env = getEnv();
  return createClient<Database>(env.supabaseUrl, env.secretKey, clientOptions);
}

/** A fresh client with the publishable key and no session (anon), or a session after sign-in. */
export function anonClient(): Client {
  const env = getEnv();
  return createClient<Database>(env.supabaseUrl, env.publishableKey, clientOptions);
}

const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let sequence = 0;

/** Unique per run and per call: `int+<run>-<label>-<n>@salonix.test`. */
export function uniqueEmail(label: string): string {
  sequence += 1;
  return `int+${runId}-${label}-${sequence}@salonix.test`;
}

export function uniqueSuffix(): string {
  sequence += 1;
  return `${runId}-${sequence}`;
}

export const TEST_PASSWORD = "Salonix-test-2026!";

export interface TestUser {
  id: string;
  email: string;
  password: string;
  /** Client signed in as this user with a real password session. */
  client: Client;
}

/**
 * Creates a confirmed user with the admin API, then signs in with the password on a fresh client so
 * every role in a test uses its own real session (real JWT, RLS applies).
 */
export async function createConfirmedUser(
  options: { label?: string; fullName?: string; locale?: Locale; accountType?: AccountType } = {},
): Promise<TestUser> {
  const email = uniqueEmail(options.label ?? "user");
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
    user_metadata: {
      full_name: options.fullName ?? "Test User",
      locale: options.locale ?? "fr",
      account_type: options.accountType ?? "customer",
    },
  });
  if (error) throw error;
  const client = await signIn(email, TEST_PASSWORD);
  return { id: data.user.id, email, password: TEST_PASSWORD, client };
}

export async function signIn(email: string, password: string): Promise<Client> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}

export async function accessToken(client: Client): Promise<string> {
  const { data } = await client.auth.getSession();
  if (!data.session) throw new Error("client has no session");
  return data.session.access_token;
}

async function idBySlug(
  table: "cities" | "salon_categories" | "service_categories",
  slug: string,
): Promise<string> {
  const { data, error } = await anonClient().from(table).select("id").eq("slug", slug).single();
  if (error) throw error;
  return data.id;
}

export const cityId = (slug: string) => idBySlug("cities", slug);
export const salonCategoryId = (slug: string) => idBySlug("salon_categories", slug);

/** Calls the create_salon RPC as the given user and fails the test on error. */
export async function createSalon(
  client: Client,
  input: { name?: string; audience?: Audience; city?: string; categories?: string[] } = {},
): Promise<SalonRow> {
  const categoryIds = await Promise.all(
    (input.categories ?? ["hair-salon"]).map((slug) => salonCategoryId(slug)),
  );
  const { data, error } = await client.rpc("create_salon", {
    p_name: input.name ?? `Salon ${uniqueSuffix()}`,
    p_audience: input.audience ?? "unisex",
    p_city_id: await cityId(input.city ?? "casablanca"),
    p_category_ids: categoryIds,
  });
  if (error) throw error;
  return data;
}

/** Raw PostgREST request (no supabase-js), to prove grants and RLS hold for direct API calls. */
export async function rest(
  path: string,
  init: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: unknown }> {
  const env = getEnv();
  const headers: Record<string, string> = {
    apikey: env.publishableKey,
    "Content-Type": "application/json",
    ...init.headers,
  };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const response = await fetch(`${env.supabaseUrl}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // keep the raw text
  }
  return { status: response.status, body };
}

export function errorCode(body: unknown): string | undefined {
  if (body && typeof body === "object" && "code" in body && typeof body.code === "string") {
    return body.code;
  }
  return undefined;
}
