import { describe, expect, it } from "vitest";
import {
  createBooking,
  createSalonBooking,
  getAvailableSlots,
  publishSalon,
  transitionBooking,
  type SalonixClient,
} from "./booking";

interface Call {
  fn: string;
  args: Record<string, unknown>;
}

/** A stand-in client that records RPC calls and answers with a canned result. */
function fakeClient(result: { data: unknown; error: unknown }) {
  const calls: Call[] = [];
  const client = {
    rpc(fn: string, args: Record<string, unknown>) {
      calls.push({ fn, args });
      return Promise.resolve(result);
    },
  } as unknown as SalonixClient;
  return { client, calls };
}

const SALON = "6f1d2c3b-4a59-4687-9a0b-1c2d3e4f5a6b";
const SERVICE = "0a1b2c3d-4e5f-4061-8728-394a5b6c7d8e";
const STAFF = "9f8e7d6c-5b4a-4321-8fed-cba987654321";
const KEY = "11111111-2222-4333-8444-555555555555";

describe("U-API-01 booking RPC wrappers", () => {
  it("maps slot queries and omits an absent staff member (any staff)", async () => {
    const { client, calls } = fakeClient({ data: [], error: null });
    const result = await getAvailableSlots(client, {
      salonId: SALON,
      serviceIds: [SERVICE],
      localDate: "2027-01-15",
    });
    expect(result).toEqual({ ok: true, data: [] });
    expect(calls).toEqual([
      {
        fn: "get_available_slots",
        args: { p_salon_id: SALON, p_service_ids: [SERVICE], p_local_date: "2027-01-15" },
      },
    ]);
  });

  it("always sends the idempotency key and omits null optional arguments", async () => {
    const { client, calls } = fakeClient({ data: { id: "b1" }, error: null });
    await createBooking(client, {
      salonId: SALON,
      serviceIds: [SERVICE],
      startAt: "2027-01-15T10:00:00+00:00",
      staffId: null,
      customerNote: undefined,
      idempotencyKey: KEY,
    });
    expect(calls[0]).toEqual({
      fn: "create_booking",
      args: {
        p_salon_id: SALON,
        p_service_ids: [SERVICE],
        p_start_at: "2027-01-15T10:00:00+00:00",
        p_idempotency_key: KEY,
      },
    });
  });

  it("passes optional arguments when present", async () => {
    const { client, calls } = fakeClient({ data: { id: "b2" }, error: null });
    await createBooking(client, {
      salonId: SALON,
      serviceIds: [SERVICE],
      startAt: "2027-01-15T10:00:00+00:00",
      staffId: STAFF,
      customerNote: "Dégradé court",
      idempotencyKey: KEY,
      source: "marketplace_mobile",
    });
    expect(calls[0]?.args).toMatchObject({
      p_staff_id: STAFF,
      p_customer_note: "Dégradé court",
      p_source: "marketplace_mobile",
    });

    await createSalonBooking(client, {
      salonId: SALON,
      serviceIds: [SERVICE],
      startAt: "2027-01-15T09:00:00+00:00",
      staffId: STAFF,
      clientName: "Walk-in",
      clientPhone: "+212612345678",
      idempotencyKey: KEY,
    });
    expect(calls[1]).toEqual({
      fn: "create_salon_booking",
      args: {
        p_salon_id: SALON,
        p_service_ids: [SERVICE],
        p_start_at: "2027-01-15T09:00:00+00:00",
        p_staff_id: STAFF,
        p_client_name: "Walk-in",
        p_client_phone: "+212612345678",
        p_idempotency_key: KEY,
      },
    });
  });

  it("returns the stable error code instead of throwing", async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: "SLOT_UNAVAILABLE", code: "PT409" },
    });
    await expect(
      createBooking(client, {
        salonId: SALON,
        serviceIds: [SERVICE],
        startAt: "2027-01-15T10:00:00+00:00",
        idempotencyKey: KEY,
      }),
    ).resolves.toEqual({ ok: false, code: "SLOT_UNAVAILABLE" });
  });

  it("maps transitions and publication, and treats a missing row as UNKNOWN", async () => {
    const { client, calls } = fakeClient({ data: null, error: null });
    expect(
      await transitionBooking(client, { bookingId: "b1", toStatus: "cancelled", reason: "Fermé" }),
    ).toEqual({ ok: false, code: "UNKNOWN" });
    expect(calls[0]).toEqual({
      fn: "transition_booking",
      args: { p_booking_id: "b1", p_to_status: "cancelled", p_reason: "Fermé" },
    });

    await publishSalon(client, SALON);
    expect(calls[1]).toEqual({ fn: "publish_salon", args: { p_salon_id: SALON } });
  });
});
