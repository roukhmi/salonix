import { assert, assertEquals, assertStringIncludes, assertThrows } from "jsr:@std/assert@1";
import { escapeHtml, formatStartLocal, renderEmail } from "./templates.ts";
import { maskEmail, parseSender } from "./transport.ts";

Deno.test("start_local is shown as the salon wall-clock time, without time zone conversion", () => {
  assertStringIncludes(formatStartLocal("2027-01-15T10:00", "fr"), "10:00");
  assertStringIncludes(formatStartLocal("2027-01-15T10:00", "en"), "2027");
  // 01:30 happened twice on 2026-09-20 in Casablanca (02:00 → 01:00): shown exactly as given.
  assertStringIncludes(formatStartLocal("2026-09-20T01:30", "ar"), "01:30");
  assertEquals(formatStartLocal("not-a-date", "fr"), "not-a-date");
  assertEquals(formatStartLocal(undefined, "fr"), "");
});

Deno.test("customer and salon versions of each event", () => {
  const payload = {
    salon_name: "Salon Atlas",
    start_local: "2027-01-15T10:00",
    services: ["Coupe homme", "Barbe"],
    client_name: "Salma B.",
  };
  assertEquals(
    renderEmail("booking_requested", "fr", { ...payload, audience: "customer" }).subject,
    "Demande envoyée à Salon Atlas",
  );
  const salon = renderEmail("booking_requested", "fr", { ...payload, audience: "salon" });
  assertEquals(salon.subject, "Nouvelle demande de rendez-vous : Salma B.");
  assertStringIncludes(salon.text, "Coupe homme, Barbe");
  assertEquals(
    renderEmail("booking_cancelled", "en", { ...payload, audience: "salon" }).subject,
    "Appointment cancelled: Salma B.",
  );
});

Deno.test("reasons appear only when given; reminders name their delay", () => {
  const base = { salon_name: "Atlas", start_local: "2027-01-15T10:00", audience: "customer" };
  assertStringIncludes(
    renderEmail("booking_rejected", "fr", { ...base, reason: "Salon fermé ce jour-là" }).text,
    "Motif : Salon fermé ce jour-là",
  );
  assert(!renderEmail("booking_rejected", "fr", { ...base, reason: "  " }).text.includes("Motif"));
  assertEquals(
    renderEmail("booking_reminder", "en", { ...base, reminder: "24h" }).subject,
    "Reminder: your appointment at Atlas is tomorrow",
  );
  assertEquals(
    renderEmail("booking_reminder", "ar", { ...base, reminder: "2h" }).subject,
    "تذكير: موعدك في Atlas بعد ساعتين",
  );
});

Deno.test("Arabic is right-to-left; unknown combinations fall back to a generic update", () => {
  const ar = renderEmail("booking_confirmed", "ar", { salon_name: "أطلس", audience: "customer" });
  assertStringIncludes(ar.html, 'lang="ar" dir="rtl"');
  assertStringIncludes(ar.html, "text-align:right");
  const fallback = renderEmail("booking_reminder", "fr", {
    salon_name: "Atlas",
    audience: "salon",
  });
  assertEquals(fallback.subject, "Mise à jour de votre rendez-vous : Atlas");
});

Deno.test("payload values are escaped in HTML", () => {
  assertEquals(
    escapeHtml(`<a href="x">'&'</a>`),
    "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
  );
  const email = renderEmail("booking_completed", "en", { salon_name: "<script>x</script>" });
  assert(!email.html.includes("<script>"));
  assertStringIncludes(email.html, "&lt;script&gt;x&lt;/script&gt;");
});

Deno.test("sender parsing and masked addresses for logs", () => {
  assertEquals(parseSender("Salonix <no-reply@salonix.ma>"), {
    name: "Salonix",
    email: "no-reply@salonix.ma",
  });
  assertEquals(parseSender("hello@salonix.ma"), { name: "Salonix", email: "hello@salonix.ma" });
  assertThrows(() => parseSender("not an address"));
  assertEquals(maskEmail("salma@example.ma"), "s***@example.ma");
});
