import { describe, expect, it } from "vitest";
import { bookOk } from "./helpers/booking";
import { getEnv } from "./helpers/env";
import { sql } from "./helpers/db";
import { createCustomer, nth, setupSalon } from "./helpers/salon";
import { createConfirmedUser } from "./helpers/supabase";
import { at, localDate } from "./helpers/time";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
const png = () => new Blob([PNG], { type: "image/png" });

describe("Phase 4 backend contracts", () => {
  it("INT-21 salon membership requires a verified invitation acceptance", async () => {
    const salon = await setupSalon({ label: "int21-members" });
    const invitee = await createConfirmedUser({ label: "int21-invitee" });
    const outsider = await createConfirmedUser({ label: "int21-outsider" });

    const directInsert = await salon.owner.client.from("salon_members").insert({
      salon_id: salon.salon.id,
      user_id: invitee.id,
      role: "manager",
    });
    expect(directInsert.error?.code).toBe("42501");

    const invite = await salon.owner.client.rpc("invite_salon_member", {
      p_salon_id: salon.salon.id,
      p_email: invitee.email.toUpperCase(),
      p_role: "manager",
    });
    expect(invite.error).toBeNull();
    expect(invite.data).toHaveLength(1);
    const invitationId = invite.data?.[0]?.invitation_id;
    expect(invitationId).toBeTruthy();
    if (!invitationId) return;

    const wrongUser = await outsider.client.rpc("accept_salon_invitation", {
      p_invitation_id: invitationId,
    });
    expect(wrongUser.error?.message).toBe("INVITATION_UNAVAILABLE");

    const accepted = await invitee.client.rpc("accept_salon_invitation", {
      p_invitation_id: invitationId,
    });
    expect(accepted.error).toBeNull();
    expect(accepted.data).toMatchObject({
      salon_id: salon.salon.id,
      user_id: invitee.id,
      role: "manager",
    });

    const duplicate = await invitee.client.rpc("accept_salon_invitation", {
      p_invitation_id: invitationId,
    });
    expect(duplicate.error?.message).toBe("INVITATION_UNAVAILABLE");

    const revokedInvite = await salon.owner.client.rpc("invite_salon_member", {
      p_salon_id: salon.salon.id,
      p_email: outsider.email,
      p_role: "staff",
    });
    const revokedId = revokedInvite.data?.[0]?.invitation_id;
    expect(revokedInvite.error).toBeNull();
    if (!revokedId) return;
    expect(
      (await salon.owner.client.rpc("revoke_salon_invitation", { p_invitation_id: revokedId }))
        .data,
    ).toBe(true);
    const revokedAcceptance = await outsider.client.rpc("accept_salon_invitation", {
      p_invitation_id: revokedId,
    });
    expect(revokedAcceptance.error?.message).toBe("INVITATION_UNAVAILABLE");
  });

  it("INT-22 portfolio consent revocation hides the copy and queues physical storage removal", async () => {
    const salon = await setupSalon({
      label: "int22-consent",
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("int22-customer");
    const booking = await bookOk(customer.client, {
      salonId: salon.salon.id,
      serviceIds: [nth(salon.services, 0).id],
      startAt: at(localDate(2), "11:00"),
    });
    const sourcePath = `customers/${customer.id}/${crypto.randomUUID()}.png`;
    expect(
      (await customer.client.storage.from("private-media").upload(sourcePath, png())).error,
    ).toBeNull();
    const source = await customer.client
      .from("media")
      .insert({
        bucket: "private-media",
        object_path: sourcePath,
        salon_id: salon.salon.id,
        purpose: "booking_reference",
        booking_id: booking.id,
        mime_type: "image/png",
        size_bytes: PNG.length,
      })
      .select("id")
      .single();
    expect(source.error).toBeNull();
    if (!source.data) return;

    const consent = await customer.client.rpc("grant_portfolio_consent", {
      p_source_media_id: source.data.id,
    });
    expect(consent.error).toBeNull();
    if (!consent.data) return;
    const directConsent = await customer.client.from("portfolio_consents").insert({
      salon_id: salon.salon.id,
      source_media_id: source.data.id,
      customer_id: customer.id,
    });
    expect(directConsent.error?.code).toBe("42501");
    const salonConsent = await salon.owner.client
      .from("portfolio_consents")
      .select("id")
      .eq("id", consent.data.id);
    expect(salonConsent.data).toEqual([{ id: consent.data.id }]);
    const stranger = await createCustomer("int22-stranger");
    const privateConsent = await stranger.client
      .from("portfolio_consents")
      .select("id")
      .eq("id", consent.data.id);
    expect(privateConsent.data).toEqual([]);

    const publicPath = `${salon.salon.id}/gallery/${consent.data.id}-${crypto.randomUUID()}.png`;
    expect(
      (await salon.owner.client.storage.from("salon-public").upload(publicPath, png())).error,
    ).toBeNull();
    const copy = await salon.owner.client
      .from("media")
      .insert({
        bucket: "salon-public",
        object_path: publicPath,
        salon_id: salon.salon.id,
        purpose: "salon_gallery",
        portfolio_consent_id: consent.data.id,
        mime_type: "image/png",
        size_bytes: PNG.length,
      })
      .select("id")
      .single();
    expect(copy.error).toBeNull();
    if (!copy.data) return;

    const { data: publicUrl } = salon.owner.client.storage
      .from("salon-public")
      .getPublicUrl(publicPath);
    expect((await fetch(publicUrl.publicUrl)).status).toBe(200);
    expect(
      (await customer.client.rpc("revoke_portfolio_consent", { p_consent_id: consent.data.id }))
        .data,
    ).toBe(true);
    const visible = await customer.client.from("media").select("id").eq("id", copy.data.id);
    expect(visible.data).toEqual([]);

    const response = await fetch(`${getEnv().supabaseUrl}/functions/v1/deliver-notifications`, {
      method: "POST",
      headers: {
        "x-cron-secret": process.env.NOTIFICATIONS_CRON_SECRET ?? "local-only-not-a-secret",
      },
    });
    expect(response.status).toBe(200);
    const remaining = await sql<{ n: number }>(
      "select count(*)::int as n from storage.objects where bucket_id = 'salon-public' and name = $1",
      [publicPath],
    );
    expect(remaining[0]?.n).toBe(0);
    expect((await fetch(publicUrl.publicUrl)).ok).toBe(false);
  });

  it("INT-23 salon calendar returns only the caller's salon and enforces bounded windows", async () => {
    const salon = await setupSalon({
      label: "int23-calendar",
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("int23-customer");
    const startAt = at(localDate(2), "12:00");
    const booking = await bookOk(customer.client, {
      salonId: salon.salon.id,
      serviceIds: [nth(salon.services, 0).id],
      startAt,
    });
    const from = new Date(new Date(startAt).getTime() - 60_000).toISOString();
    const to = new Date(new Date(startAt).getTime() + 60 * 60_000).toISOString();
    const calendar = await salon.owner.client.rpc("get_salon_calendar", {
      p_salon_id: salon.salon.id,
      p_from: from,
      p_to: to,
      p_limit: 10,
    });
    expect(calendar.error).toBeNull();
    expect(calendar.data).toHaveLength(1);
    expect(calendar.data?.[0]).toMatchObject({
      id: booking.id,
      client_name: "Client Test",
      services: [nth(salon.services, 0).name],
    });

    const outsider = await createConfirmedUser({ label: "int23-outsider" });
    const denied = await outsider.client.rpc("get_salon_calendar", {
      p_salon_id: salon.salon.id,
      p_from: from,
      p_to: to,
    });
    expect(denied.error?.message).toBe("NOT_AUTHORIZED");

    const tooWide = await salon.owner.client.rpc("get_salon_calendar", {
      p_salon_id: salon.salon.id,
      p_from: from,
      p_to: new Date(new Date(from).getTime() + 32 * 24 * 60 * 60_000).toISOString(),
    });
    expect(tooWide.error?.message).toBe("INVALID_CALENDAR_RANGE");
  });

  it("INT-24 bounded CRM search and statistics include appointment and history summaries", async () => {
    const salon = await setupSalon({
      label: "int24-crm",
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("int24-customer");
    const booking = await bookOk(customer.client, {
      salonId: salon.salon.id,
      serviceIds: [nth(salon.services, 0).id],
      startAt: at(localDate(2), "13:00"),
    });
    const history = await salon.owner.client
      .from("client_service_history")
      .insert({
        salon_id: salon.salon.id,
        client_profile_id: booking.client_profile_id,
        booking_id: booking.id,
        notes: "Coupe habituelle",
      })
      .select("id")
      .single();
    expect(history.error).toBeNull();

    const clients = await salon.owner.client.rpc("get_salon_clients", {
      p_salon_id: salon.salon.id,
      p_query: "Client Test",
    });
    expect(clients.error).toBeNull();
    expect(clients.data).toHaveLength(1);
    expect(clients.data?.[0]).toMatchObject({
      client_profile_id: booking.client_profile_id,
      display_name: "Client Test",
      appointment_count: 1,
      completed_count: 0,
      upcoming_count: 1,
      recent_services: [nth(salon.services, 0).name],
      history_count: 1,
    });

    const badQuery = await salon.owner.client.rpc("get_salon_clients", {
      p_salon_id: salon.salon.id,
      p_query: "x",
    });
    expect(badQuery.error?.message).toBe("INVALID_CLIENT_QUERY");

    const stats = await salon.owner.client.rpc("get_salon_stats", {
      p_salon_id: salon.salon.id,
      p_from: localDate(1),
      p_to: localDate(4),
    });
    expect(stats.error).toBeNull();
    expect(stats.data).toEqual([
      expect.objectContaining({
        appointment_count: 1,
        confirmed_count: 1,
        unique_client_count: 1,
        completed_revenue_minor: 0,
      }),
    ]);

    const outsider = await createConfirmedUser({ label: "int24-outsider" });
    const privateStats = await outsider.client.rpc("get_salon_stats", {
      p_salon_id: salon.salon.id,
      p_from: localDate(1),
      p_to: localDate(4),
    });
    expect(privateStats.error?.message).toBe("NOT_AUTHORIZED");
    const wideRange = await salon.owner.client.rpc("get_salon_stats", {
      p_salon_id: salon.salon.id,
      p_from: localDate(0),
      p_to: localDate(90),
    });
    expect(wideRange.error?.message).toBe("INVALID_STATS_RANGE");
  });
});
