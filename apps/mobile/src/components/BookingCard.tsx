import React from "react";
import { t, isRTL, type TranslationKey } from "../i18n";
import type { MyBooking } from "../services/api";

export interface BookingCardProps {
  booking: MyBooking;
  onCancel?: (booking: MyBooking) => void;
  isCancelling?: boolean;
}

const statusColors: Record<string, { bg: string; text: string }> = {
  confirmed: { bg: "#ecfdf5", text: "#065f46" },
  pending: { bg: "#fffbeb", text: "#92400e" },
  cancelled: { bg: "#fef2f2", text: "#991b1b" },
  rejected: { bg: "#fef2f2", text: "#991b1b" },
  completed: { bg: "#f3f4f6", text: "#374151" },
  no_show: { bg: "#fef2f2", text: "#991b1b" },
  expired: { bg: "#f3f4f6", text: "#6b7280" },
};

export function BookingCard({ booking, onCancel, isCancelling }: BookingCardProps) {
  const rtl = isRTL();
  const colors = statusColors[booking.status] || { bg: "#f3f4f6", text: "#374151" };
  const statusLabel = t(`bookings.status.${booking.status}` as TranslationKey);

  return (
    <div
      data-testid={`booking-card-${booking.id}`}
      style={{
        borderRadius: 16,
        backgroundColor: "#ffffff",
        border: "1px solid #f0e6ec",
        padding: 16,
        marginBottom: 14,
        direction: rtl ? "rtl" : "ltr",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h4 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "#221319" }}>
          {booking.salon_name}
        </h4>
        <span
          style={{
            padding: "4px 8px",
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            backgroundColor: colors.bg,
            color: colors.text,
          }}
        >
          {statusLabel}
        </span>
      </div>

      <div style={{ marginTop: 8, fontSize: 13, color: "#6b5c65" }}>
        <p style={{ margin: "2px 0" }}>
          <strong>{booking.services.join(", ")}</strong>
        </p>
        <p style={{ margin: "2px 0" }}>
          📅 {booking.start_local} · {booking.staff_display_name}
        </p>
        {booking.total_price_minor ? (
          <p style={{ margin: "2px 0", fontWeight: 600, color: "#7a1a4c" }}>
            {(booking.total_price_minor / 100).toFixed(0)} {booking.currency}
          </p>
        ) : null}
      </div>

      {booking.can_cancel && onCancel ? (
        <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            disabled={isCancelling}
            onClick={() => onCancel(booking)}
            style={{
              padding: "6px 14px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 500,
              backgroundColor: "#fee2e2",
              color: "#991b1b",
              border: "none",
              cursor: isCancelling ? "not-allowed" : "pointer",
            }}
          >
            {isCancelling ? t("bookings.cancelling") : t("bookings.cancel")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
