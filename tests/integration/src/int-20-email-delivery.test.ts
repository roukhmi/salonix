import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { getEnv } from "./helpers/env";
import { waitForEmail } from "./helpers/mailpit";
import { createConfirmedUser } from "./helpers/supabase";

/**
 * INT-20 — the `deliver-notifications` Edge Function delivers outbox e-mails to the local Mailpit
 * inbox (phase-2-contracts.md §4.7, §5). The engine → outbox path is covered by INT-19; here the
 * outbox rows are queued directly with the service role so the function is tested on its own.
 */

/** The local stack's value from supabase/config.toml ([edge_runtime.secrets]); not a real secret. */
const CRON_SECRET = process.env.NOTIFICATIONS_CRON_SECRET ?? "local-only-not-a-secret";

function serviceClient() {
  const env = getEnv();
  // Untyped on purpose: fixtures only, independent of the generated database types.
  return createClient(env.supabaseUrl, env.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function invoke(secret?: string): Promise<Response> {
  return fetch(`${getEnv().supabaseUrl}/functions/v1/deliver-notifications`, {
    method: "POST",
    headers: secret === undefined ? {} : { "x-cron-secret": secret },
  });
}

async function queueEmail(
  userId: string,
  type: string,
  payload: Record<string, unknown>,
): Promise<number> {
  const admin = serviceClient();
  const { data: notification, error } = await admin
    .from("notifications")
    .insert({ user_id: userId, type, payload })
    .select("id")
    .single();
  if (error) throw error;
  const { data: delivery, error: deliveryError } = await admin
    .from("notification_deliveries")
    .insert({ notification_id: notification.id, channel: "email" })
    .select("id")
    .single();
  if (deliveryError) throw deliveryError;
  return delivery.id as number;
}

async function deliveryRow(id: number) {
  const { data, error } = await serviceClient()
    .from("notification_deliveries")
    .select("status, attempts, provider_message_id, last_error")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data as {
    status: string;
    attempts: number;
    provider_message_id: string | null;
    last_error: string | null;
  };
}

const confirmation = {
  status: "confirmed",
  salon_name: "Salon Atlas",
  salon_slug: "salon-atlas-abc123",
  start_at: "2027-01-15T10:00:00Z",
  end_at: "2027-01-15T10:30:00Z",
  timezone: "Africa/Casablanca",
  start_local: "2027-01-15T10:00",
  services: ["Coupe homme", "Barbe"],
  audience: "customer",
};

describe("INT-20 notification e-mails are delivered by the Edge Function", () => {
  it("INT-20 refuses callers without the scheduler secret and claims nothing", async () => {
    const user = await createConfirmedUser({ label: "int20-auth" });
    const id = await queueEmail(user.id, "booking_confirmed", confirmation);

    expect((await invoke()).status).toBe(401);
    expect((await invoke("wrong-secret")).status).toBe(401);
    expect((await deliveryRow(id)).status).toBe("pending");

    const get = await fetch(`${getEnv().supabaseUrl}/functions/v1/deliver-notifications`, {
      headers: { "x-cron-secret": CRON_SECRET },
    });
    expect(get.status).toBe(405);
  });

  it("INT-20 sends a French confirmation with the salon wall-clock time and records it as sent", async () => {
    const user = await createConfirmedUser({ label: "int20-fr", locale: "fr" });
    const id = await queueEmail(user.id, "booking_confirmed", confirmation);

    const response = await invoke(CRON_SECRET);
    expect(response.status).toBe(200);
    const summary = (await response.json()) as { claimed: number; sent: number; failed: number };
    expect(summary.sent).toBeGreaterThanOrEqual(1);

    const email = await waitForEmail(user.email);
    expect(email.subject).toBe("Rendez-vous confirmé chez Salon Atlas");
    expect(email.text).toContain("10:00");
    expect(email.text).toContain("2027");
    expect(email.text).toContain("Coupe homme, Barbe");
    expect(email.html).toContain('lang="fr" dir="ltr"');

    const row = await deliveryRow(id);
    expect(row).toMatchObject({ status: "sent", attempts: 1, last_error: null });
    expect(row.provider_message_id).toBeTruthy();
  });

  it("INT-20 sends Arabic e-mails right-to-left and escapes HTML from the payload", async () => {
    const user = await createConfirmedUser({ label: "int20-ar", locale: "ar" });
    const id = await queueEmail(user.id, "booking_reminder", {
      ...confirmation,
      salon_name: "<b>Atlas</b> & Co",
      services: ["قص الشعر"],
      reminder: "2h",
    });

    expect((await invoke(CRON_SECRET)).status).toBe(200);
    const email = await waitForEmail(user.email);
    expect(email.subject).toBe("تذكير: موعدك في <b>Atlas</b> & Co بعد ساعتين");
    expect(email.html).toContain('lang="ar" dir="rtl"');
    expect(email.html).toContain("&lt;b&gt;Atlas&lt;/b&gt; &amp; Co");
    expect(email.html).not.toContain("<b>Atlas</b>");
    expect(email.text).toContain("10:00");
    expect((await deliveryRow(id)).status).toBe("sent");
  });

  it("INT-20 never sends the same delivery twice", async () => {
    const user = await createConfirmedUser({ label: "int20-once", locale: "en" });
    const id = await queueEmail(user.id, "booking_completed", confirmation);

    expect((await invoke(CRON_SECRET)).status).toBe(200);
    expect((await deliveryRow(id)).attempts).toBe(1);
    expect((await invoke(CRON_SECRET)).status).toBe(200);

    const row = await deliveryRow(id);
    expect(row).toMatchObject({ status: "sent", attempts: 1 });
    expect((await waitForEmail(user.email)).subject).toBe("Thank you for visiting Salon Atlas");
  });
});
