import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * In-app notifications written by the booking engine (phase-2-contracts.md §5). RLS returns the
 * signed-in user's rows only; the only writable column is `read_at`.
 */
export type NotificationType =
  | "booking_requested"
  | "booking_confirmed"
  | "booking_rejected"
  | "booking_cancelled"
  | "booking_expired"
  | "booking_reminder"
  | "booking_completed";

export interface NotificationPayload {
  status?: string;
  salon_name?: string;
  salon_slug?: string;
  start_local?: string;
  services?: string[];
  client_name?: string;
  reason?: string;
  reminder?: string;
  audience?: "customer" | "salon";
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  bookingId: string | null;
  payload: NotificationPayload;
  readAt: string | null;
  createdAt: string;
}

export const NOTIFICATIONS_PAGE_SIZE = 20;

/** Unread notifications of the signed-in user (header bell); null when the query fails. */
export const unreadNotificationCount = cache(async (): Promise<number | null> => {
  try {
    const supabase = await createClient();
    const { count, error } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .is("read_at", null);
    if (error) {
      console.error("[notifications] unread count failed", error.message);
      return null;
    }
    return count ?? 0;
  } catch (error) {
    console.error("[notifications] unread count failed", error);
    return null;
  }
});

function asPayload(value: unknown): NotificationPayload {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as NotificationPayload)
    : {};
}

/** One page of notifications, newest first, and whether an older page exists. */
export async function myNotifications(
  page: number,
): Promise<{ items: NotificationItem[]; hasMore: boolean } | null> {
  try {
    const supabase = await createClient();
    const from = (page - 1) * NOTIFICATIONS_PAGE_SIZE;
    const { data, error } = await supabase
      .from("notifications")
      .select("id, type, booking_id, payload, read_at, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + NOTIFICATIONS_PAGE_SIZE);
    if (error) {
      console.error("[notifications] list failed", error.message);
      return null;
    }
    const rows = data ?? [];
    return {
      items: rows.slice(0, NOTIFICATIONS_PAGE_SIZE).map((row) => ({
        id: row.id,
        type: row.type,
        bookingId: row.booking_id,
        payload: asPayload(row.payload),
        readAt: row.read_at,
        createdAt: row.created_at,
      })),
      hasMore: rows.length > NOTIFICATIONS_PAGE_SIZE,
    };
  } catch (error) {
    console.error("[notifications] list failed", error);
    return null;
  }
}
