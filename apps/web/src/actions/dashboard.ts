"use server";

import { zonedTimeToUtc } from "@salonix/domain";
import { DEFAULT_LOCALE, isLocale } from "@salonix/validation";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  dashboardClientNotesSchema,
  dashboardHoursSchema,
  dashboardSalonSchema,
  dashboardServiceSchema,
  dashboardStaffSchema,
  dashboardTransitionSchema,
  dashboardWalkInSchema,
  nullableDashboardContact,
} from "@/lib/dashboard-validation";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/lib/viewer";

type DashboardNotice =
  | "saved"
  | "serviceAdded"
  | "staffAdded"
  | "assignmentSaved"
  | "hoursAdded"
  | "hoursRemoved"
  | "appointmentAdded"
  | "transitionSaved"
  | "clientSaved"
  | "published"
  | "unpublished"
  | "imageSaved";

function formRecord(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

function localeOf(value: unknown) {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

function dashboardPath(locale: string, salonId: string, result?: string) {
  const suffix = result ? `?notice=${encodeURIComponent(result)}` : "";
  return `/${locale}/dashboard/${salonId}${suffix}`;
}

function finish(locale: string, salonId: string, notice: DashboardNotice): never {
  revalidatePath(dashboardPath(locale, salonId));
  redirect(dashboardPath(locale, salonId, notice));
}

function fail(locale: string, salonId: string): never {
  redirect(`${dashboardPath(locale, salonId)}?notice=error`);
}

async function authenticatedClient() {
  const supabase = await createClient();
  const userId = await currentUserId(supabase);
  return userId ? { supabase, userId } : null;
}

export async function saveSalonSettingsAction(formData: FormData) {
  const raw = formRecord(formData);
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = dashboardSalonSchema.safeParse(raw);
  if (!parsed.success) {
    console.error(
      "[dashboard] salon settings validation failed",
      parsed.error.issues.map(({ path, code }) => ({ path, code })),
    );
    return fail(locale, salonId);
  }
  const auth = await authenticatedClient();
  if (!auth) {
    console.error("[dashboard] salon settings update rejected: no authenticated user");
    return fail(locale, salonId);
  }

  const { error } = await auth.supabase
    .from("salons")
    .update({
      name: parsed.data.name,
      description: nullableDashboardContact(parsed.data.description),
      address_line: nullableDashboardContact(parsed.data.address),
      phone: nullableDashboardContact(parsed.data.phone),
      whatsapp: nullableDashboardContact(parsed.data.whatsapp),
      email: nullableDashboardContact(parsed.data.email),
      booking_mode: parsed.data.bookingMode,
    })
    .eq("id", parsed.data.salonId);
  if (error) {
    console.error("[dashboard] salon settings update failed", error.code, error.message);
    return fail(locale, salonId);
  }
  return finish(locale, salonId, "saved");
}

export async function addServiceAction(formData: FormData) {
  const raw = formRecord(formData);
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = dashboardServiceSchema.safeParse(raw);
  if (!parsed.success) return fail(locale, salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, salonId);

  const priceMinor =
    parsed.data.priceType === "on_request" ? null : Number(parsed.data.price) * 100;
  const { error } = await auth.supabase.from("services").insert({
    salon_id: parsed.data.salonId,
    name: parsed.data.name,
    description: nullableDashboardContact(parsed.data.description),
    price_type: parsed.data.priceType,
    price_minor: priceMinor,
    duration_minutes: parsed.data.duration,
    buffer_minutes: parsed.data.buffer,
  });
  if (error) return fail(locale, salonId);
  return finish(locale, salonId, "serviceAdded");
}

export async function addStaffAction(formData: FormData) {
  const raw = formRecord(formData);
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = dashboardStaffSchema.safeParse(raw);
  if (!parsed.success) return fail(locale, salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, salonId);

  const { error } = await auth.supabase.from("staff").insert({
    salon_id: parsed.data.salonId,
    display_name: parsed.data.displayName,
    bio: nullableDashboardContact(parsed.data.bio),
  });
  if (error) return fail(locale, salonId);
  return finish(locale, salonId, "staffAdded");
}

export async function assignServiceAction(formData: FormData) {
  const raw = formRecord(formData);
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = dashboardStaffSchema
    .pick({ salonId: true, locale: true })
    .extend({
      staffId: dashboardServiceSchema.shape.salonId,
      serviceId: dashboardServiceSchema.shape.salonId,
      unlink: z.enum(["true", "false"]).transform((value) => value === "true"),
    })
    .safeParse(raw);
  if (!parsed.success) return fail(locale, salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, salonId);

  const query = auth.supabase.from("staff_services");
  const result = parsed.data.unlink
    ? await query
        .delete()
        .eq("salon_id", parsed.data.salonId)
        .eq("staff_id", parsed.data.staffId)
        .eq("service_id", parsed.data.serviceId)
    : await query.insert({
        salon_id: parsed.data.salonId,
        staff_id: parsed.data.staffId,
        service_id: parsed.data.serviceId,
      });
  if (result.error) return fail(locale, salonId);
  return finish(locale, salonId, "assignmentSaved");
}

export async function addSalonHoursAction(formData: FormData) {
  const raw = formRecord(formData);
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = dashboardHoursSchema.safeParse(raw);
  if (!parsed.success) return fail(locale, salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, salonId);

  const { error } = await auth.supabase.from("salon_hours").insert({
    salon_id: parsed.data.salonId,
    weekday: parsed.data.weekday,
    opens_at: `${parsed.data.opensAt}:00`,
    closes_at: `${parsed.data.closesAt}:00`,
  });
  if (error) return fail(locale, salonId);
  return finish(locale, salonId, "hoursAdded");
}

export async function removeSalonHoursAction(formData: FormData) {
  const raw = formRecord(formData);
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = z
    .object({
      salonId: dashboardServiceSchema.shape.salonId,
      locale: dashboardServiceSchema.shape.locale,
      hoursId: dashboardServiceSchema.shape.salonId,
    })
    .safeParse(raw);
  if (!parsed.success) return fail(locale, salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, salonId);
  const { error } = await auth.supabase
    .from("salon_hours")
    .delete()
    .eq("salon_id", parsed.data.salonId)
    .eq("id", parsed.data.hoursId);
  if (error) return fail(locale, salonId);
  return finish(locale, salonId, "hoursRemoved");
}

export async function addWalkInAction(formData: FormData) {
  const raw = {
    salonId: formData.get("salonId"),
    locale: formData.get("locale"),
    staffId: formData.get("staffId"),
    localDate: formData.get("localDate"),
    localTime: formData.get("localTime"),
    clientName: formData.get("clientName"),
    clientPhone: formData.get("clientPhone"),
    note: formData.get("note"),
    idempotencyKey: formData.get("idempotencyKey"),
    serviceIds: formData
      .getAll("serviceId")
      .filter((value): value is string => typeof value === "string"),
  };
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = dashboardWalkInSchema.safeParse(raw);
  if (!parsed.success) return fail(locale, salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, salonId);

  const { data: salon } = await auth.supabase
    .from("salons")
    .select("timezone")
    .eq("id", parsed.data.salonId)
    .maybeSingle();
  if (!salon) return fail(locale, salonId);
  let startAt: string;
  try {
    startAt = zonedTimeToUtc(
      parsed.data.localDate,
      parsed.data.localTime,
      salon.timezone,
    ).toISOString();
  } catch {
    return fail(locale, salonId);
  }
  const { error } = await auth.supabase.rpc("create_salon_booking", {
    p_salon_id: parsed.data.salonId,
    p_service_ids: parsed.data.serviceIds,
    p_start_at: startAt,
    p_staff_id: parsed.data.staffId,
    p_client_name: parsed.data.clientName,
    p_client_phone: parsed.data.clientPhone || undefined,
    p_note: parsed.data.note || undefined,
    p_idempotency_key: parsed.data.idempotencyKey,
  });
  if (error) return fail(locale, salonId);
  return finish(locale, salonId, "appointmentAdded");
}

export async function transitionDashboardBookingAction(formData: FormData) {
  const raw = formRecord(formData);
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = dashboardTransitionSchema.safeParse(raw);
  if (!parsed.success) return fail(locale, salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, salonId);
  const reason = parsed.data.reason || undefined;
  const { error } = await auth.supabase.rpc("transition_booking", {
    p_booking_id: parsed.data.bookingId,
    p_to_status: parsed.data.status,
    p_reason: reason,
  });
  if (error) return fail(locale, salonId);
  return finish(locale, salonId, "transitionSaved");
}

export async function saveClientNotesAction(formData: FormData) {
  const raw = formRecord(formData);
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = dashboardClientNotesSchema.safeParse(raw);
  if (!parsed.success) return fail(locale, salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, salonId);
  const { error } = await auth.supabase
    .from("client_salon_profiles")
    .update({ notes: parsed.data.notes || null })
    .eq("salon_id", parsed.data.salonId)
    .eq("id", parsed.data.clientId);
  if (error) return fail(locale, salonId);
  return finish(locale, salonId, "clientSaved");
}

export async function changePublishingAction(formData: FormData) {
  const raw = formRecord(formData);
  const locale = localeOf(raw.locale);
  const salonId = typeof raw.salonId === "string" ? raw.salonId : "";
  const parsed = z
    .object({
      salonId: dashboardServiceSchema.shape.salonId,
      locale: dashboardServiceSchema.shape.locale,
      operation: z.enum(["publish", "unpublish"]),
    })
    .safeParse(raw);
  if (!parsed.success) return fail(locale, salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, salonId);
  const { error } =
    parsed.data.operation === "publish"
      ? await auth.supabase.rpc("publish_salon", { p_salon_id: parsed.data.salonId })
      : await auth.supabase.rpc("unpublish_salon", { p_salon_id: parsed.data.salonId });
  if (error) return fail(locale, salonId);
  return finish(locale, salonId, parsed.data.operation === "publish" ? "published" : "unpublished");
}

export async function uploadSalonImageAction(formData: FormData) {
  const salonId = formData.get("salonId");
  const locale = localeOf(formData.get("locale"));
  const kind = formData.get("kind");
  const file = formData.get("file");
  const parsed = z
    .object({
      salonId: dashboardServiceSchema.shape.salonId,
      kind: z.enum(["logo", "cover"]),
    })
    .safeParse({ salonId, kind });
  if (!parsed.success || !(file instanceof File) || file.size < 1 || file.size > 5 * 1024 * 1024) {
    return fail(locale, typeof salonId === "string" ? salonId : "");
  }
  const extension =
    file.type === "image/jpeg"
      ? "jpg"
      : file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : null;
  if (!extension) return fail(locale, parsed.data.salonId);
  const auth = await authenticatedClient();
  if (!auth) return fail(locale, parsed.data.salonId);

  const path = `${parsed.data.salonId}/${parsed.data.kind}/${randomUUID()}.${extension}`;
  const { error: uploadError } = await auth.supabase.storage
    .from("salon-public")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return fail(locale, parsed.data.salonId);
  const purpose = parsed.data.kind === "logo" ? "salon_logo" : "salon_cover";
  const { error: mediaError } = await auth.supabase.from("media").insert({
    bucket: "salon-public",
    object_path: path,
    salon_id: parsed.data.salonId,
    purpose,
    mime_type: file.type,
    size_bytes: file.size,
  });
  if (mediaError) {
    await auth.supabase.storage.from("salon-public").remove([path]);
    return fail(locale, parsed.data.salonId);
  }
  const update =
    parsed.data.kind === "logo"
      ? auth.supabase.from("salons").update({ logo_path: path }).eq("id", parsed.data.salonId)
      : auth.supabase.from("salons").update({ cover_path: path }).eq("id", parsed.data.salonId);
  const { error: updateError } = await update;
  if (updateError) {
    await auth.supabase.from("media").delete().eq("bucket", "salon-public").eq("object_path", path);
    await auth.supabase.storage.from("salon-public").remove([path]);
    return fail(locale, parsed.data.salonId);
  }
  return finish(locale, parsed.data.salonId, "imageSaved");
}

export async function newWalkInKey() {
  return randomUUID();
}
