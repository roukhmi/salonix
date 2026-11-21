import { z } from "zod";
import { fullNameSchema } from "./auth";
import { localeSchema } from "./locale";
import { optionalMoroccanPhoneSchema } from "./phone";

/** Fields a user may change on their own profile (matches the column grants on `profiles`). */
export const profileUpdateSchema = z.object({
  fullName: fullNameSchema,
  phone: optionalMoroccanPhoneSchema,
  locale: localeSchema,
});
export type ProfileUpdateInput = z.input<typeof profileUpdateSchema>;
export type ProfileUpdateData = z.output<typeof profileUpdateSchema>;
