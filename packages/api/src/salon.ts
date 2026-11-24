import type { Database } from "@salonix/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiErrorCode, type ApiResult, type RpcErrorLike } from "./errors";

export type SalonApiClient = SupabaseClient<Database>;
export type SalonRole = Database["public"]["Enums"]["salon_member_role"];
export type SalonLocale = Database["public"]["Enums"]["app_locale"];

export interface SalonInvitation {
  invitation_id: string;
  invited_email: string;
  role: SalonRole;
  expires_at: string;
}

export interface SalonCalendarEntry {
  id: string;
  staff_id: string;
  staff_name: string;
  client_profile_id: string;
  client_name: string | null;
  client_phone: string | null;
  start_at: string;
  end_at: string;
  status: Database["public"]["Enums"]["booking_status"];
  services: string[];
}

export type SalonClientSummary =
  Database["public"]["Functions"]["get_salon_clients"]["Returns"][number];
export type SalonStats = Database["public"]["Functions"]["get_salon_stats"]["Returns"][number];

async function call<T>(
  request: PromiseLike<{ data: T | null; error: RpcErrorLike | null }>,
): Promise<ApiResult<T>> {
  const { data, error } = await request;
  if (error) return { ok: false, code: apiErrorCode(error) };
  if (data === null) return { ok: false, code: "UNKNOWN" };
  return { ok: true, data };
}

/** Owner-only invitation; acceptance must be performed by the verified invitee's own session. */
export async function inviteSalonMember(
  client: SalonApiClient,
  input: { salonId: string; email: string; role: Exclude<SalonRole, "owner"> },
): Promise<ApiResult<SalonInvitation>> {
  const result = await call(
    client.rpc("invite_salon_member", {
      p_salon_id: input.salonId,
      p_email: input.email,
      p_role: input.role,
    }),
  );
  if (!result.ok) return result;
  const invitation = result.data[0];
  return invitation ? { ok: true, data: invitation } : { ok: false, code: "UNKNOWN" };
}

export function acceptSalonInvitation(
  client: SalonApiClient,
  invitationId: string,
): Promise<ApiResult<Database["public"]["Tables"]["salon_members"]["Row"]>> {
  return call(client.rpc("accept_salon_invitation", { p_invitation_id: invitationId }));
}

/**
 * Builds a shareable locator URL. The invitation ID grants no access by itself; the accept RPC
 * still requires the signed-in user's verified email to match the invite.
 */
export function createSalonInvitationUrl(
  siteUrl: string,
  invitationId: string,
  locale: SalonLocale,
): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invitationId)) {
    throw new TypeError("Invalid invitation id");
  }
  if (!["ar", "fr", "en"].includes(locale)) throw new TypeError("Invalid locale");
  const url = new URL(siteUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new TypeError("Invitation URL must use HTTP or HTTPS");
  }
  url.pathname = `/${locale}/invitations/accept`;
  url.search = "";
  url.hash = "";
  url.searchParams.set("invitation_id", invitationId);
  return url.toString();
}

export function revokeSalonInvitation(
  client: SalonApiClient,
  invitationId: string,
): Promise<ApiResult<boolean>> {
  return call(client.rpc("revoke_salon_invitation", { p_invitation_id: invitationId }));
}

export function grantPortfolioConsent(
  client: SalonApiClient,
  sourceMediaId: string,
): Promise<ApiResult<Database["public"]["Tables"]["portfolio_consents"]["Row"]>> {
  return call(client.rpc("grant_portfolio_consent", { p_source_media_id: sourceMediaId }));
}

export function revokePortfolioConsent(
  client: SalonApiClient,
  consentId: string,
): Promise<ApiResult<boolean>> {
  return call(client.rpc("revoke_portfolio_consent", { p_consent_id: consentId }));
}

export interface SalonCalendarQuery {
  salonId: string;
  from: string;
  to: string;
  limit?: number;
  offset?: number;
}

export function getSalonCalendar(
  client: SalonApiClient,
  query: SalonCalendarQuery,
): Promise<ApiResult<SalonCalendarEntry[]>> {
  return call(
    client.rpc("get_salon_calendar", {
      p_salon_id: query.salonId,
      p_from: query.from,
      p_to: query.to,
      ...(query.limit === undefined ? {} : { p_limit: query.limit }),
      ...(query.offset === undefined ? {} : { p_offset: query.offset }),
    }),
  );
}

export interface SalonClientsQuery {
  salonId: string;
  /** Omit for the latest clients; otherwise 3–100 characters, searched literally. */
  query?: string | null;
  /** RPC caps this at 100; offsets are capped at 5,000. */
  limit?: number;
  offset?: number;
}

export function getSalonClients(
  client: SalonApiClient,
  query: SalonClientsQuery,
): Promise<ApiResult<SalonClientSummary[]>> {
  return call(
    client.rpc("get_salon_clients", {
      p_salon_id: query.salonId,
      ...(query.query == null ? {} : { p_query: query.query }),
      ...(query.limit === undefined ? {} : { p_limit: query.limit }),
      ...(query.offset === undefined ? {} : { p_offset: query.offset }),
    }),
  );
}

export interface SalonStatsQuery {
  salonId: string;
  /** Inclusive salon-local date range, at most 90 days. */
  from: string;
  to: string;
}

export function getSalonStats(
  client: SalonApiClient,
  query: SalonStatsQuery,
): Promise<ApiResult<SalonStats[]>> {
  return call(
    client.rpc("get_salon_stats", {
      p_salon_id: query.salonId,
      p_from: query.from,
      p_to: query.to,
    }),
  );
}
