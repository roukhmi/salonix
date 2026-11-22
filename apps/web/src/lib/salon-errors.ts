/**
 * Error codes raised by the `create_salon` RPC (contract: the Postgres error message is the
 * code). Each one is translated under `dashboard.createSalon.errors.<code>`; anything else is
 * reported as `UNKNOWN` with a generic message.
 */
export const CREATE_SALON_ERROR_CODES = [
  "NOT_AUTHORIZED",
  "INVALID_NAME",
  "INVALID_CITY",
  "INVALID_CATEGORY",
  "INVALID_NEIGHBORHOOD",
  "SALON_LIMIT_REACHED",
] as const;

export type CreateSalonErrorCode = (typeof CREATE_SALON_ERROR_CODES)[number];
export type CreateSalonErrorKey = CreateSalonErrorCode | "UNKNOWN";

/** Form field that an error belongs to; errors without a field are shown above the form. */
export type CreateSalonField = "name" | "cityId" | "categoryIds";

export interface CreateSalonFailure {
  key: CreateSalonErrorKey;
  field?: CreateSalonField;
}

const FIELD_OF: Partial<Record<CreateSalonErrorCode, CreateSalonField>> = {
  INVALID_NAME: "name",
  INVALID_CITY: "cityId",
  INVALID_CATEGORY: "categoryIds",
};

function isCreateSalonErrorCode(value: string): value is CreateSalonErrorCode {
  return (CREATE_SALON_ERROR_CODES as readonly string[]).includes(value);
}

/** Maps an RPC error (`{ message: "INVALID_CITY", … }`) to the message key and form field. */
export function createSalonFailureFrom(
  error: { message?: string | null } | null | undefined,
): CreateSalonFailure {
  const code = error?.message?.trim() ?? "";
  if (!isCreateSalonErrorCode(code)) return { key: "UNKNOWN" };
  const field = FIELD_OF[code];
  return field ? { key: code, field } : { key: code };
}

export function isCreateSalonErrorKey(value: unknown): value is CreateSalonErrorKey {
  return value === "UNKNOWN" || (typeof value === "string" && isCreateSalonErrorCode(value));
}
