import { z } from "zod";

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const emptyToNull = (value: string) => (value.trim() === "" ? null : value.trim());
const localDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  });

export const dashboardSalonSchema = z.object({
  salonId: uuid,
  locale: z.enum(["ar", "fr", "en"]),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000),
  address: z.string().trim().max(200),
  phone: z
    .string()
    .trim()
    .max(16)
    .refine((value) => value === "" || /^\+[1-9]\d{6,14}$/.test(value)),
  whatsapp: z
    .string()
    .trim()
    .max(16)
    .refine((value) => value === "" || /^\+[1-9]\d{6,14}$/.test(value)),
  email: z
    .string()
    .trim()
    .max(254)
    .refine((value) => value === "" || z.email().safeParse(value).success),
  bookingMode: z.enum(["manual", "automatic"]),
});

export const dashboardServiceSchema = z
  .object({
    salonId: uuid,
    locale: z.enum(["ar", "fr", "en"]),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000),
    priceType: z.enum(["fixed", "starting_at", "on_request"]),
    price: z
      .string()
      .regex(/^\d{0,7}$/)
      .optional(),
    duration: z.coerce.number().int().min(5).max(720),
    buffer: z.coerce.number().int().min(0).max(240),
  })
  .refine((value) => value.priceType === "on_request" || Boolean(value.price), {
    path: ["price"],
  });

export const dashboardStaffSchema = z.object({
  salonId: uuid,
  locale: z.enum(["ar", "fr", "en"]),
  displayName: z.string().trim().min(1).max(80),
  bio: z.string().trim().max(500),
});

export const dashboardHoursSchema = z
  .object({
    salonId: uuid,
    locale: z.enum(["ar", "fr", "en"]),
    weekday: z.coerce.number().int().min(1).max(7),
    opensAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    closesAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  })
  .refine((value) => value.closesAt > value.opensAt, { path: ["closesAt"] });

export const dashboardWalkInSchema = z.object({
  salonId: uuid,
  locale: z.enum(["ar", "fr", "en"]),
  staffId: uuid,
  serviceIds: z.array(uuid).min(1).max(5),
  localDate,
  localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  clientName: z.string().trim().min(1).max(120),
  clientPhone: z
    .string()
    .trim()
    .max(16)
    .refine((value) => value === "" || /^\+[1-9]\d{6,14}$/.test(value)),
  note: z.string().trim().max(500),
  idempotencyKey: uuid,
});

export const dashboardTransitionSchema = z.object({
  salonId: uuid,
  locale: z.enum(["ar", "fr", "en"]),
  bookingId: uuid,
  status: z.enum(["confirmed", "rejected", "cancelled", "completed", "no_show"]),
  reason: z.string().trim().max(300),
});

export const dashboardClientNotesSchema = z.object({
  salonId: uuid,
  locale: z.enum(["ar", "fr", "en"]),
  clientId: uuid,
  notes: z.string().trim().max(2000),
});

export const nullableDashboardContact = emptyToNull;
