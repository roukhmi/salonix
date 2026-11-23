/**
 * The parts of a booking attempt that must survive a reload or the sign-in redirect but do not
 * belong in the URL: the customer's note and the current idempotency key. Kept in
 * sessionStorage (this tab only); every access is guarded because storage can be unavailable.
 */
export interface BookingAttempt {
  key: string;
  fingerprint: string;
}

export interface BookingDraft {
  note: string;
  attempt: BookingAttempt | null;
  savedAt: number;
}

const PREFIX = "salonix:booking:";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function storageKey(salonId: string): string {
  return `${PREFIX}${salonId}`;
}

export function readDraft(salonId: string): BookingDraft | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(salonId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<BookingDraft>;
    if (typeof value.savedAt !== "number" || Date.now() - value.savedAt > MAX_AGE_MS) return null;
    const attempt =
      value.attempt &&
      typeof value.attempt.key === "string" &&
      typeof value.attempt.fingerprint === "string"
        ? { key: value.attempt.key, fingerprint: value.attempt.fingerprint }
        : null;
    return {
      note: typeof value.note === "string" ? value.note : "",
      attempt,
      savedAt: value.savedAt,
    };
  } catch {
    return null;
  }
}

export function writeDraft(salonId: string, draft: Omit<BookingDraft, "savedAt">): void {
  try {
    window.sessionStorage.setItem(
      storageKey(salonId),
      JSON.stringify({ ...draft, savedAt: Date.now() } satisfies BookingDraft),
    );
  } catch {
    // Storage disabled or full: the flow still works, only the draft is not kept.
  }
}

export function clearDraft(salonId: string): void {
  try {
    window.sessionStorage.removeItem(storageKey(salonId));
  } catch {
    // Nothing to clear.
  }
}
