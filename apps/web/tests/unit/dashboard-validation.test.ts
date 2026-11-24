import { describe, expect, it } from "vitest";
import {
  dashboardHoursSchema,
  dashboardSalonSchema,
  dashboardServiceSchema,
  dashboardTransitionSchema,
  dashboardWalkInSchema,
} from "@/lib/dashboard-validation";

const salonId = "8d6e7c2d-702c-48af-a203-20dc20dbf945";
const staffId = "5a8b7d34-57ad-4734-a3ee-763bd11a613a";
const serviceId = "45954df4-d436-48f0-85d5-86aa80ea5c36";

describe("Phase 4 dashboard forms", () => {
  it("ONB-02 validates profile settings and E.164 salon contacts", () => {
    const valid = dashboardSalonSchema.safeParse({
      salonId,
      locale: "fr",
      name: "Salon Atlas",
      description: "",
      address: "",
      phone: "+212612345678",
      whatsapp: "",
      email: "hello@example.test",
      bookingMode: "manual",
    });
    expect(valid.success).toBe(true);
    expect(
      dashboardSalonSchema.safeParse({
        salonId,
        locale: "fr",
        name: "Salon Atlas",
        description: "",
        address: "",
        phone: "0612345678",
        whatsapp: "",
        email: "",
        bookingMode: "automatic",
      }).success,
    ).toBe(false);
  });

  it("ONB-08 rejects invalid or overnight opening-hour ranges", () => {
    const base = { salonId, locale: "ar", weekday: "1", opensAt: "09:00", closesAt: "17:00" };
    expect(dashboardHoursSchema.safeParse(base).success).toBe(true);
    expect(dashboardHoursSchema.safeParse({ ...base, closesAt: "09:00" }).success).toBe(false);
    expect(dashboardHoursSchema.safeParse({ ...base, opensAt: "25:00" }).success).toBe(false);
  });

  it("ONB-10 validates catalog prices, duration, and on-request services", () => {
    const base = {
      salonId,
      locale: "en",
      name: "Haircut",
      description: "",
      duration: "30",
      buffer: "5",
    };
    expect(
      dashboardServiceSchema.safeParse({ ...base, priceType: "fixed", price: "120" }).success,
    ).toBe(true);
    expect(dashboardServiceSchema.safeParse({ ...base, priceType: "on_request" }).success).toBe(
      true,
    );
    expect(dashboardServiceSchema.safeParse({ ...base, priceType: "fixed" }).success).toBe(false);
    expect(
      dashboardServiceSchema.safeParse({ ...base, duration: "4", priceType: "fixed", price: "120" })
        .success,
    ).toBe(false);
  });

  it("BKL-03 validates salon-entered appointments and permitted transition values", () => {
    const base = {
      salonId,
      locale: "en",
      staffId,
      serviceIds: [serviceId],
      localDate: "2026-12-01",
      localTime: "10:30",
      clientName: "Samira",
      clientPhone: "+212612345678",
      note: "",
      idempotencyKey: "31ed4b7f-9abf-4f34-9911-a9858b2b2441",
    };
    expect(dashboardWalkInSchema.safeParse(base).success).toBe(true);
    expect(dashboardWalkInSchema.safeParse({ ...base, serviceIds: [] }).success).toBe(false);
    expect(
      dashboardTransitionSchema.safeParse({
        salonId,
        locale: "en",
        bookingId: serviceId,
        status: "confirmed",
        reason: "",
      }).success,
    ).toBe(true);
    expect(
      dashboardTransitionSchema.safeParse({
        salonId,
        locale: "en",
        bookingId: serviceId,
        status: "expired",
        reason: "",
      }).success,
    ).toBe(false);
  });
});
