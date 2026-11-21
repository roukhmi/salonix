import { z } from "zod";

export const SALON_AUDIENCES = ["men", "women", "unisex"] as const;
export type SalonAudience = (typeof SALON_AUDIENCES)[number];

export const MAX_SALON_CATEGORIES = 5;

/** Input of the `create_salon` RPC (docs/database/erd.md §5). */
export const createSalonSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "salonNameTooShort" })
    .max(120, { error: "salonNameTooLong" }),
  audience: z.enum(SALON_AUDIENCES, { error: "invalidAudience" }),
  cityId: z.guid({ error: "invalidCity" }),
  neighborhoodId: z.guid({ error: "invalidNeighborhood" }).nullish(),
  categoryIds: z
    .array(z.guid({ error: "invalidCategory" }))
    .min(1, { error: "invalidCategory" })
    .max(MAX_SALON_CATEGORIES, { error: "tooManyCategories" }),
});
export type CreateSalonInput = z.input<typeof createSalonSchema>;
export type CreateSalonData = z.output<typeof createSalonSchema>;
