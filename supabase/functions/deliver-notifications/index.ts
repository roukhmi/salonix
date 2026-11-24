// Delivers pending notification e-mails from the outbox (docs/database/phase-2-contracts.md §4.7).
// Called by a scheduler (pg_cron + pg_net in cloud environments) or by tests — never by browsers:
// the caller must send NOTIFICATIONS_CRON_SECRET in the `x-cron-secret` header. JWT verification
// is off for this function (supabase/config.toml) because the scheduler has no user session.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import {
  type Locale,
  type NotificationPayload,
  type NotificationType,
  renderEmail,
} from "./templates.ts";
import { emailTransportFromEnv } from "./transport.ts";

const BATCH_SIZE = 50;

interface ClaimedDelivery {
  delivery_id: number;
  channel: string;
  attempts: number;
  notification_id: string;
  type: NotificationType;
  payload: NotificationPayload;
  recipient_email: string | null;
  recipient_locale: Locale;
}

interface ClaimedPortfolioCleanup {
  cleanup_id: number;
  bucket: "salon-public";
  object_path: string;
}

type Outcome = "sent" | "skipped" | "failed";

/** Constant-time comparison: response times reveal nothing about the expected secret. */
function safeEqual(provided: string, expected: string): boolean {
  const a = new TextEncoder().encode(provided);
  const b = new TextEncoder().encode(expected);
  let difference = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    difference |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return difference === 0;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: { allow: "POST" } });
  }
  const secret = Deno.env.get("NOTIFICATIONS_CRON_SECRET");
  if (!secret || !safeEqual(request.headers.get("x-cron-secret") ?? "", secret)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
  if (!supabaseUrl || !serviceKey) {
    console.error("[deliver-notifications] SUPABASE_URL or the service key is missing");
    return Response.json({ error: "misconfigured" }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: cleanups, error: cleanupError } = await supabase.rpc(
    "claim_portfolio_media_cleanup",
    { p_limit: BATCH_SIZE },
  );
  const purgeSummary = { purged: 0, purgeFailed: 0 };
  if (cleanupError) {
    purgeSummary.purgeFailed += 1;
    console.error("[deliver-notifications] portfolio cleanup claim failed", cleanupError.message);
  } else {
    for (const cleanup of (cleanups ?? []) as ClaimedPortfolioCleanup[]) {
      const { error: removeError } = await supabase.storage
        .from(cleanup.bucket)
        .remove([cleanup.object_path]);
      const cleaned = removeError === null;
      const { error: completionError } = await supabase.rpc("complete_portfolio_media_cleanup", {
        p_cleanup_id: cleanup.cleanup_id,
        p_cleaned: cleaned,
      });
      if (removeError || completionError) {
        purgeSummary.purgeFailed += 1;
        console.error(
          "[deliver-notifications] portfolio cleanup failed",
          cleanup.cleanup_id,
          removeError?.message ?? completionError?.message,
        );
      } else {
        purgeSummary.purged += 1;
      }
    }
  }

  let transport;
  try {
    transport = emailTransportFromEnv();
  } catch (error) {
    console.error(
      "[deliver-notifications] e-mail transport:",
      error instanceof Error ? error.message : error,
    );
    return Response.json({ error: "misconfigured", ...purgeSummary }, { status: 500 });
  }

  const { data, error } = await supabase.rpc("claim_notification_deliveries", {
    p_limit: BATCH_SIZE,
  });
  if (error) {
    console.error("[deliver-notifications] claim failed", error.code, error.message);
    return Response.json({ error: "claim_failed" }, { status: 500 });
  }

  const deliveries = (data ?? []) as ClaimedDelivery[];
  const summary = { claimed: deliveries.length, sent: 0, skipped: 0, failed: 0 };

  for (const delivery of deliveries) {
    let outcome: Outcome;
    let failure: string | null = null;
    let providerMessageId: string | null = null;
    try {
      if (delivery.channel !== "email" || !delivery.recipient_email) {
        outcome = "skipped";
        failure = "no e-mail address for this recipient";
      } else {
        const email = renderEmail(delivery.type, delivery.recipient_locale, delivery.payload ?? {});
        providerMessageId = await transport.send({ to: delivery.recipient_email, ...email });
        outcome = "sent";
      }
    } catch (sendError) {
      outcome = "failed";
      failure = (sendError instanceof Error ? sendError.message : String(sendError)).slice(0, 500);
    }

    const { error: completeError } = await supabase.rpc("complete_notification_delivery", {
      p_delivery_id: delivery.delivery_id,
      p_status: outcome,
      p_error: failure,
      p_provider_message_id: providerMessageId,
    });
    if (completeError) {
      console.error(
        "[deliver-notifications] complete failed",
        delivery.delivery_id,
        completeError.message,
      );
    }
    summary[outcome] += 1;
  }

  return Response.json({ ...summary, ...purgeSummary });
});
