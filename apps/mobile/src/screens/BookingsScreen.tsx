import React, { useEffect, useState } from "react";
import { t, isRTL } from "../i18n";
import { mobileApi, type MyBooking } from "../services/api";
import { BookingCard } from "../components/BookingCard";

export interface BookingsScreenProps {
  onSignInRequired: () => void;
  isAuthenticated: boolean;
}

export function BookingsScreen({ onSignInRequired, isAuthenticated }: BookingsScreenProps) {
  const [activeTab, setActiveTab] = useState<"upcoming" | "past">("upcoming");
  const [bookings, setBookings] = useState<MyBooking[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const rtl = isRTL();

  const loadBookings = async () => {
    if (!isAuthenticated) return;
    setIsLoading(true);
    try {
      const data = await mobileApi.getMyBookings(activeTab);
      setBookings(data);
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBookings();
  }, [activeTab, isAuthenticated]);

  const handleCancelBooking = async (booking: MyBooking) => {
    if (typeof window !== "undefined" && !window.confirm(t("bookings.cancelConfirm"))) return;
    setCancellingId(booking.id);
    try {
      await mobileApi.cancelBooking(booking.id, "Annulé depuis l'application mobile");
      await loadBookings();
    } catch {
      // ignore
    } finally {
      setCancellingId(null);
    }
  };

  if (!isAuthenticated) {
    return (
      <div
        data-testid="bookings-unauthenticated"
        style={{
          padding: 24,
          textAlign: "center",
          maxWidth: 500,
          margin: "40px auto 0",
          direction: rtl ? "rtl" : "ltr",
        }}
      >
        <p style={{ color: "#6b5c65", fontSize: 16, marginBottom: 16 }}>
          {t("profile.notSignedIn")}
        </p>
        <button
          type="button"
          onClick={onSignInRequired}
          style={{
            padding: "10px 20px",
            borderRadius: 10,
            backgroundColor: "#7a1a4c",
            color: "#ffffff",
            fontWeight: 600,
            border: "none",
            cursor: "pointer",
          }}
        >
          {t("auth.signIn")}
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="bookings-screen"
      style={{
        padding: 16,
        maxWidth: 600,
        margin: "0 auto",
        direction: rtl ? "rtl" : "ltr",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <h1 style={{ margin: "0 0 16px", fontSize: 22, fontWeight: 700, color: "#221319" }}>
        {t("bookings.title")}
      </h1>

      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        <button
          type="button"
          data-testid="tab-upcoming"
          onClick={() => setActiveTab("upcoming")}
          style={{
            flex: 1,
            padding: 10,
            borderRadius: 8,
            border: activeTab === "upcoming" ? "2px solid #7a1a4c" : "1px solid #dcd1d7",
            backgroundColor: activeTab === "upcoming" ? "#fbf2f6" : "#ffffff",
            color: activeTab === "upcoming" ? "#7a1a4c" : "#221319",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {t("bookings.upcoming")}
        </button>
        <button
          type="button"
          data-testid="tab-past"
          onClick={() => setActiveTab("past")}
          style={{
            flex: 1,
            padding: 10,
            borderRadius: 8,
            border: activeTab === "past" ? "2px solid #7a1a4c" : "1px solid #dcd1d7",
            backgroundColor: activeTab === "past" ? "#fbf2f6" : "#ffffff",
            color: activeTab === "past" ? "#7a1a4c" : "#221319",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {t("bookings.past")}
        </button>
      </div>

      {isLoading ? (
        <p style={{ textAlign: "center", color: "#8a7b83" }}>...</p>
      ) : bookings.length === 0 ? (
        <p
          data-testid="empty-bookings"
          style={{ textAlign: "center", color: "#8a7b83", padding: "40px 0" }}
        >
          {activeTab === "upcoming" ? t("bookings.emptyUpcoming") : t("bookings.emptyPast")}
        </p>
      ) : (
        bookings.map((bkg) => (
          <BookingCard
            key={bkg.id}
            booking={bkg}
            onCancel={handleCancelBooking}
            isCancelling={cancellingId === bkg.id}
          />
        ))
      )}
    </div>
  );
}
