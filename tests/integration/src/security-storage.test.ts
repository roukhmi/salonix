import { describe, expect, it } from "vitest";
import { bookOk } from "./helpers/booking";
import { sql } from "./helpers/db";
import { createCustomer, loginOf, nth, setupSalon } from "./helpers/salon";
import { anonClient, type Client } from "./helpers/supabase";
import { at, localDate, sleep } from "./helpers/time";

/**
 * SEC-08: storage policies (rls-matrix.md §5, phase-2-contracts.md §6). Buckets are created by
 * migration: `salon-public` (public) and `private-media` (private), 5 MiB, jpeg/png/webp.
 */

// A valid 1×1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
const png = () => new Blob([PNG], { type: "image/png" });

type Bucket = "salon-public" | "private-media";

function upload(client: Client, bucket: Bucket, path: string, body: Blob = png()) {
  return client.storage.from(bucket).upload(path, body, { contentType: body.type, upsert: false });
}

async function objectExists(bucket: Bucket, path: string): Promise<boolean> {
  const rows = await sql<{ n: number }>(
    `select count(*)::int as n from storage.objects where bucket_id = $1 and name = $2`,
    [bucket, path],
  );
  return (rows[0]?.n ?? 0) > 0;
}

async function canDownload(client: Client, bucket: Bucket, path: string): Promise<boolean> {
  const { data, error } = await client.storage.from(bucket).download(path);
  if (error || !data) return false;
  return Buffer.from(await data.arrayBuffer()).equals(PNG);
}

describe("SEC-08 storage paths enforce tenant/customer ownership; signed URLs expire", () => {
  it("SEC-08 buckets exist with the contract's visibility, size and MIME limits", async () => {
    const buckets = await sql<{
      id: string;
      public: boolean;
      file_size_limit: string | null;
      allowed_mime_types: string[] | null;
    }>(
      `select id, public, file_size_limit::text as file_size_limit, allowed_mime_types
         from storage.buckets where id in ('salon-public', 'private-media') order by id`,
    );
    expect(buckets.map((b) => [b.id, b.public, Number(b.file_size_limit)])).toEqual([
      ["private-media", false, 5 * 1024 * 1024],
      ["salon-public", true, 5 * 1024 * 1024],
    ]);
    for (const bucket of buckets) {
      expect([...(bucket.allowed_mime_types ?? [])].sort(), bucket.id).toEqual([
        "image/jpeg",
        "image/png",
        "image/webp",
      ]);
    }
  });

  it("SEC-08 salon-public: only the owner or a manager of the path's salon writes; anyone reads", async () => {
    const a = await setupSalon({
      label: "sec08-a",
      staff: [{ name: "Staff A", account: true }],
      managers: 1,
    });
    const b = await setupSalon({ label: "sec08-b" });
    const customer = await createCustomer("sec08-public-customer");
    const logo = `${a.salon.id}/logo/${crypto.randomUUID()}.png`;
    const gallery = `${a.salon.id}/gallery/${crypto.randomUUID()}.png`;

    const byOwner = await upload(a.owner.client, "salon-public", logo);
    expect(byOwner.error).toBeNull();
    const byManager = await upload(nth(a.managers, 0).client, "salon-public", gallery);
    expect(byManager.error).toBeNull();

    const denied: [string, Client, string][] = [
      [
        "staff of A",
        loginOf(nth(a.staff, 0)).client,
        `${a.salon.id}/gallery/${crypto.randomUUID()}.png`,
      ],
      ["owner of B", b.owner.client, `${a.salon.id}/cover/${crypto.randomUUID()}.png`],
      ["customer", customer.client, `${a.salon.id}/gallery/${crypto.randomUUID()}.png`],
      ["anon", anonClient(), `${a.salon.id}/gallery/${crypto.randomUUID()}.png`],
      ["owner of A, B's folder", a.owner.client, `${b.salon.id}/logo/${crypto.randomUUID()}.png`],
    ];
    for (const [who, client, path] of denied) {
      const result = await upload(client, "salon-public", path);
      expect(result.error, who).not.toBeNull();
      expect(await objectExists("salon-public", path), who).toBe(false);
    }

    // Public read through the CDN URL, no session.
    const { data: url } = anonClient().storage.from("salon-public").getPublicUrl(logo);
    const response = await fetch(url.publicUrl);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer()).equals(PNG)).toBe(true);

    // Others cannot overwrite or delete A's object.
    const overwrite = await b.owner.client.storage
      .from("salon-public")
      .upload(logo, png(), { contentType: "image/png", upsert: true });
    expect(overwrite.error).not.toBeNull();
    await b.owner.client.storage.from("salon-public").remove([logo]);
    await loginOf(nth(a.staff, 0)).client.storage.from("salon-public").remove([logo]);
    expect(await objectExists("salon-public", logo)).toBe(true);

    // Bucket limits: MIME type and size.
    const text = await upload(
      a.owner.client,
      "salon-public",
      `${a.salon.id}/gallery/${crypto.randomUUID()}.txt`,
      new Blob(["bonjour"], { type: "text/plain" }),
    );
    expect(text.error).not.toBeNull();
    const huge = `${a.salon.id}/gallery/${crypto.randomUUID()}.png`;
    const tooBig = await upload(
      a.owner.client,
      "salon-public",
      huge,
      new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: "image/png" }),
    );
    expect(tooBig.error).not.toBeNull();
    expect(await objectExists("salon-public", huge)).toBe(false);

    const removed = await a.owner.client.storage.from("salon-public").remove([logo]);
    expect(removed.error).toBeNull();
    expect(await objectExists("salon-public", logo)).toBe(false);
  });

  it("SEC-08 private-media customers/{uid}: only that customer writes; salon members read only through a media row linking it to their salon's booking", async () => {
    const day = localDate(2);
    const salon = await setupSalon({
      label: "sec08-private",
      staff: [{ name: "Staff", account: true }],
      managers: 1,
      settings: { booking_mode: "automatic" },
    });
    const otherSalon = await setupSalon({
      label: "sec08-private-other",
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("sec08-owner-of-photo");
    const intruder = await createCustomer("sec08-intruder");
    const booking = await bookOk(customer.client, {
      salonId: salon.salon.id,
      serviceIds: [nth(salon.services, 0).id],
      startAt: at(day, "10:00"),
    });
    const photo = `customers/${customer.id}/${crypto.randomUUID()}.png`;

    for (const [who, client] of [
      ["another customer", intruder.client],
      ["salon owner", salon.owner.client],
      ["anon", anonClient()],
    ] as const) {
      const path = `customers/${customer.id}/${crypto.randomUUID()}.png`;
      const result = await upload(client, "private-media", path);
      expect(result.error, who).not.toBeNull();
      expect(await objectExists("private-media", path), who).toBe(false);
    }
    expect((await upload(customer.client, "private-media", photo)).error).toBeNull();
    expect(await canDownload(customer.client, "private-media", photo)).toBe(true);

    const staffClient = loginOf(nth(salon.staff, 0)).client;
    const managerClient = nth(salon.managers, 0).client;
    for (const [who, client] of [
      ["another customer", intruder.client],
      ["salon owner (no media row yet)", salon.owner.client],
      ["salon staff (no media row yet)", staffClient],
      ["anon", anonClient()],
    ] as const) {
      expect(await canDownload(client, "private-media", photo), who).toBe(false);
      const signed = await client.storage.from("private-media").createSignedUrl(photo, 60);
      expect(signed.error, `${who} signed URL`).not.toBeNull();
    }

    // The customer attaches the photo to their booking.
    const media = await customer.client
      .from("media")
      .insert({
        bucket: "private-media",
        object_path: photo,
        salon_id: salon.salon.id,
        purpose: "booking_reference",
        booking_id: booking.id,
        mime_type: "image/png",
        size_bytes: PNG.length,
      })
      .select("owner_id")
      .single();
    expect(media.error).toBeNull();
    expect(media.data?.owner_id).toBe(customer.id);

    for (const [who, client] of [
      ["salon owner", salon.owner.client],
      ["salon manager", managerClient],
      ["salon staff", staffClient],
    ] as const) {
      expect(await canDownload(client, "private-media", photo), who).toBe(true);
    }
    for (const [who, client] of [
      ["another salon's owner", otherSalon.owner.client],
      ["another customer", intruder.client],
    ] as const) {
      expect(await canDownload(client, "private-media", photo), who).toBe(false);
    }

    // Reading is not writing: the salon cannot replace or delete the customer's photo.
    const replace = await salon.owner.client.storage
      .from("private-media")
      .upload(photo, png(), { contentType: "image/png", upsert: true });
    expect(replace.error).not.toBeNull();
    await salon.owner.client.storage.from("private-media").remove([photo]);
    expect(await objectExists("private-media", photo)).toBe(true);

    // A forged media row (another customer's photo linked to the intruder's own booking elsewhere)
    // must not open that photo to the other salon.
    const intruderBooking = await bookOk(intruder.client, {
      salonId: otherSalon.salon.id,
      serviceIds: [nth(otherSalon.services, 0).id],
      startAt: at(day, "10:00"),
    });
    await intruder.client.from("media").insert({
      bucket: "private-media",
      object_path: photo,
      salon_id: otherSalon.salon.id,
      purpose: "booking_reference",
      booking_id: intruderBooking.id,
      mime_type: "image/png",
      size_bytes: PNG.length,
    });
    expect(await canDownload(otherSalon.owner.client, "private-media", photo)).toBe(false);

    // Removing the link revokes the salon's access; the customer keeps theirs.
    const unlink = await customer.client
      .from("media")
      .delete()
      .eq("object_path", photo)
      .select("id");
    expect(unlink.data).toHaveLength(1);
    expect(await canDownload(salon.owner.client, "private-media", photo)).toBe(false);
    expect(await canDownload(staffClient, "private-media", photo)).toBe(false);
    expect(await canDownload(customer.client, "private-media", photo)).toBe(true);
  });

  it("SEC-08 salons/{salon_id}/clients/…: salon members write and read; other salons and the client (unshared) do not", async () => {
    const salon = await setupSalon({
      label: "sec08-clients",
      staff: [{ name: "Staff", account: true }],
      settings: { booking_mode: "automatic" },
    });
    const otherSalon = await setupSalon({ label: "sec08-clients-other" });
    const customer = await createCustomer("sec08-client");
    const booking = await bookOk(customer.client, {
      salonId: salon.salon.id,
      serviceIds: [nth(salon.services, 0).id],
      startAt: at(localDate(2), "10:00"),
    });
    const folder = `salons/${salon.salon.id}/clients/${booking.client_profile_id}`;
    const staffClient = loginOf(nth(salon.staff, 0)).client;

    const byStaff = `${folder}/${crypto.randomUUID()}.png`;
    expect((await upload(staffClient, "private-media", byStaff)).error).toBeNull();
    expect(await canDownload(salon.owner.client, "private-media", byStaff)).toBe(true);

    const foreign = `${folder}/${crypto.randomUUID()}.png`;
    expect((await upload(otherSalon.owner.client, "private-media", foreign)).error).not.toBeNull();
    expect(await objectExists("private-media", foreign)).toBe(false);
    expect(await canDownload(otherSalon.owner.client, "private-media", byStaff)).toBe(false);
    expect(await canDownload(customer.client, "private-media", byStaff)).toBe(false);
  });

  it("SEC-08 media rows: public purposes of published salons for everyone; private rows only for the uploader and the linked salon", async () => {
    const day = localDate(2);
    const salon = await setupSalon({
      label: "sec08-media",
      settings: { booking_mode: "automatic" },
    });
    const other = await setupSalon({ label: "sec08-media-other" });
    const customer = await createCustomer("sec08-media-customer");
    const stranger = await createCustomer("sec08-media-stranger");
    const book = (who: typeof customer, time: string) =>
      bookOk(who.client, {
        salonId: salon.salon.id,
        serviceIds: [nth(salon.services, 0).id],
        startAt: at(day, time),
      });
    const booking = await book(customer, "10:00");
    const strangerBooking = await book(stranger, "11:00");
    const image = { mime_type: "image/png", size_bytes: PNG.length };

    const logoPath = `${salon.salon.id}/logo/${crypto.randomUUID()}.png`;
    expect((await upload(salon.owner.client, "salon-public", logoPath)).error).toBeNull();
    const logo = await salon.owner.client
      .from("media")
      .insert({
        bucket: "salon-public",
        object_path: logoPath,
        salon_id: salon.salon.id,
        purpose: "salon_logo",
        ...image,
      })
      .select("id")
      .single();
    expect(logo.error).toBeNull();
    const foreign = await other.owner.client.from("media").insert({
      bucket: "salon-public",
      object_path: `${salon.salon.id}/cover/${crypto.randomUUID()}.png`,
      salon_id: salon.salon.id,
      purpose: "salon_cover",
      ...image,
    });
    expect(foreign.error?.code).toBe("42501");

    const photoPath = `customers/${customer.id}/${crypto.randomUUID()}.png`;
    expect((await upload(customer.client, "private-media", photoPath)).error).toBeNull();
    const photo = await customer.client
      .from("media")
      .insert({
        bucket: "private-media",
        object_path: photoPath,
        salon_id: salon.salon.id,
        purpose: "booking_reference",
        booking_id: booking.id,
        ...image,
      })
      .select("id")
      .single();
    expect(photo.error).toBeNull();
    // A photo can only be attached to one's own booking.
    const wrongBooking = await customer.client.from("media").insert({
      bucket: "private-media",
      object_path: `customers/${customer.id}/${crypto.randomUUID()}.png`,
      salon_id: salon.salon.id,
      purpose: "booking_reference",
      booking_id: strangerBooking.id,
      ...image,
    });
    expect(wrongBooking.error?.code).toBe("42501");

    const ids = [logo.data?.id ?? "", photo.data?.id ?? ""];
    const visible = async (client: Client) => {
      const { data, error } = await client.from("media").select("id").in("id", ids);
      expect(error).toBeNull();
      return (data ?? []).map((row) => row.id).sort();
    };
    const onlyLogo = [logo.data?.id ?? ""];
    expect(await visible(anonClient())).toEqual(onlyLogo);
    expect(await visible(stranger.client)).toEqual(onlyLogo);
    expect(await visible(other.owner.client)).toEqual(onlyLogo);
    expect(await visible(salon.owner.client)).toEqual([...ids].sort());
    expect(await visible(customer.client)).toEqual([...ids].sort());
  });

  it("SEC-08 private objects are only served through signed URLs, which expire", async () => {
    const customer = await createCustomer("sec08-signed");
    const photo = `customers/${customer.id}/${crypto.randomUUID()}.png`;
    expect((await upload(customer.client, "private-media", photo)).error).toBeNull();

    const { data: publicUrl } = anonClient().storage.from("private-media").getPublicUrl(photo);
    expect((await fetch(publicUrl.publicUrl)).ok).toBe(false);

    const signed = await customer.client.storage.from("private-media").createSignedUrl(photo, 2);
    expect(signed.error).toBeNull();
    const signedUrl = signed.data?.signedUrl ?? "";
    const fresh = await fetch(signedUrl);
    expect(fresh.status).toBe(200);
    expect(Buffer.from(await fresh.arrayBuffer()).equals(PNG)).toBe(true);

    await sleep(4_000);
    const expired = await fetch(signedUrl);
    expect(expired.ok).toBe(false);
    expect([400, 401, 403]).toContain(expired.status);
  });
});
