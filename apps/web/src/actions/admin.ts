"use server";

import { apiErrorCode, type ApiFailureCode } from "@salonix/api";
import { DEFAULT_LOCALE, isLocale } from "@salonix/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/lib/viewer";

const uuid = z.uuid();
const reason = z.string().trim().max(500).optional();

type AdminSection = "salons" | "reviews" | "reports" | "users";

function localeOf(value: unknown) {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

function back(locale: string, section: AdminSection, result: "ok" | ApiFailureCode): never {
  const path = `/${locale}/admin/${section}`;
  revalidatePath(path);
  redirect(result === "ok" ? `${path}?notice=ok` : `${path}?error=${result}`);
}

/**
 * Runs one admin/moderation RPC as the signed-in user. The RPC checks the platform role again
 * (docs/database/phase-6-contracts.md), so a forged form cannot do more than the caller may.
 */
async function run(fn: string, args: Record<string, unknown>): Promise<"ok" | ApiFailureCode> {
  const supabase = await createClient();
  if (!(await currentUserId(supabase))) return "NOT_AUTHORIZED";
  const { error } = await (
    supabase as unknown as {
      rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ error: unknown }>;
    }
  ).rpc(fn, args);
  if (!error) return "ok";
  const code = apiErrorCode(error as { message?: string; code?: string });
  if (code === "UNKNOWN") console.error(`[admin] ${fn} failed`, error);
  return code;
}

export async function setSalonSuspendedAction(formData: FormData) {
  const locale = localeOf(formData.get("locale"));
  const parsed = z
    .object({ salonId: uuid, suspended: z.enum(["true", "false"]), reason })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(locale, "salons", "INVALID_REASON");
  back(
    locale,
    "salons",
    await run("admin_set_salon_suspended", {
      p_salon_id: parsed.data.salonId,
      p_suspended: parsed.data.suspended === "true",
      p_reason: parsed.data.reason || null,
    }),
  );
}

export async function setSalonVerifiedAction(formData: FormData) {
  const locale = localeOf(formData.get("locale"));
  const parsed = z
    .object({ salonId: uuid, verified: z.enum(["true", "false"]) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(locale, "salons", "NOT_FOUND");
  back(
    locale,
    "salons",
    await run("admin_set_salon_verified", {
      p_salon_id: parsed.data.salonId,
      p_verified: parsed.data.verified === "true",
    }),
  );
}

export async function moderateReviewAction(formData: FormData) {
  const locale = localeOf(formData.get("locale"));
  const parsed = z
    .object({ reviewId: uuid, status: z.enum(["published", "hidden", "flagged"]), reason })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(locale, "reviews", "INVALID_REASON");
  back(
    locale,
    "reviews",
    await run("moderate_review", {
      p_review_id: parsed.data.reviewId,
      p_status: parsed.data.status,
      p_reason: parsed.data.reason || null,
    }),
  );
}

export async function resolveReportAction(formData: FormData) {
  const locale = localeOf(formData.get("locale"));
  const parsed = z
    .object({
      reportId: uuid,
      status: z.enum(["reviewing", "resolved", "dismissed"]),
      note: reason,
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(locale, "reports", "INVALID_REASON");
  back(
    locale,
    "reports",
    await run("resolve_report", {
      p_report_id: parsed.data.reportId,
      p_status: parsed.data.status,
      p_note: parsed.data.note || null,
    }),
  );
}

export async function setPlatformRoleAction(formData: FormData) {
  const locale = localeOf(formData.get("locale"));
  const parsed = z
    .object({ userId: uuid, role: z.enum(["admin", "moderator", "none"]) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(locale, "users", "NOT_FOUND");
  back(
    locale,
    "users",
    await run("admin_set_platform_role", {
      p_user_id: parsed.data.userId,
      p_role: parsed.data.role === "none" ? null : parsed.data.role,
    }),
  );
}

/** Any signed-in user reports a salon or a review; the result is shown on the page they came from. */
export async function reportContentAction(formData: FormData) {
  const locale = localeOf(formData.get("locale"));
  const returnTo = safeNextPath(formData.get("returnTo")) ?? `/${locale}`;
  const parsed = z
    .object({
      targetType: z.enum(["salon", "review"]),
      targetId: uuid,
      reason: z.enum(["spam", "inappropriate", "fake", "harassment", "other"]),
      details: z.string().trim().max(1000).optional(),
    })
    .safeParse(Object.fromEntries(formData));
  const separator = returnTo.includes("?") ? "&" : "?";
  if (!parsed.success) redirect(`${returnTo}${separator}report=INVALID_REASON`);
  const result = await run("report_content", {
    p_target_type: parsed.data.targetType,
    p_target_id: parsed.data.targetId,
    p_reason: parsed.data.reason,
    p_details: parsed.data.details || null,
  });
  redirect(`${returnTo}${separator}report=${result}`);
}
