import React, { useEffect, useState } from "react";
import { t, isRTL } from "../i18n";
import { mobileApi } from "../services/api";

export interface SalonDetailsScreenProps {
  slug: string;
  onBookNow: (salonId: string, preselectedServiceId?: string) => void;
  onBack: () => void;
}

interface SalonPageData {
  salon: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    address_line: string | null;
    phone: string | null;
    whatsapp: string | null;
    cover_path: string | null;
    logo_path: string | null;
    rating_avg: number | null;
    rating_count: number;
    is_verified: boolean;
  };
  services: Array<{
    id: string;
    name: string;
    description: string | null;
    price_minor: number | null;
    price_type: "fixed" | "starting_at" | "on_request";
    duration_minutes: number;
  }>;
  staff: Array<{
    id: string;
    display_name: string;
  }>;
  reviews: Array<{
    id: string;
    rating: number;
    comment: string | null;
    reviewer_name: string | null;
    created_at: string;
  }>;
}

export function SalonDetailsScreen({ slug, onBookNow, onBack }: SalonDetailsScreenProps) {
  const [data, setData] = useState<SalonPageData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const rtl = isRTL();

  useEffect(() => {
    mobileApi
      .getSalonPage(slug)
      .then((res) => {
        setData(res as unknown as SalonPageData);
        setIsLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load salon");
        setIsLoading(false);
      });
  }, [slug]);

  if (isLoading) {
    return <div style={{ padding: 20, textAlign: "center" }}>...</div>;
  }

  if (error || !data) {
    return (
      <div style={{ padding: 20, textAlign: "center" }}>
        <p style={{ color: "#991b1b" }}>{error || "Salon not found"}</p>
        <button type="button" onClick={onBack}>
          Retour
        </button>
      </div>
    );
  }

  const { salon, services, staff, reviews } = data;

  return (
    <div
      data-testid="salon-details-screen"
      style={{
        maxWidth: 600,
        margin: "0 auto",
        paddingBottom: 80,
        direction: rtl ? "rtl" : "ltr",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div style={{ position: "relative", height: 200, backgroundColor: "#f7f1f4" }}>
        {salon.cover_path ? (
          <img
            src={salon.cover_path}
            alt={salon.name}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : null}
        <button
          type="button"
          onClick={onBack}
          style={{
            position: "absolute",
            top: 14,
            insetInlineStart: 14,
            padding: "6px 12px",
            borderRadius: 8,
            backgroundColor: "rgba(255,255,255,0.9)",
            border: "none",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          ←
        </button>
      </div>

      <div style={{ padding: 16 }}>
        <h1 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 700, color: "#221319" }}>
          {salon.name}
        </h1>
        {salon.address_line ? (
          <p style={{ margin: "0 0 8px", fontSize: 14, color: "#6b5c65" }}>
            📍 {salon.address_line}
          </p>
        ) : null}

        {salon.rating_avg ? (
          <p style={{ margin: "0 0 16px", fontSize: 14, fontWeight: 600, color: "#d97706" }}>
            ★ {salon.rating_avg.toFixed(1)} ({salon.rating_count} {t("salon.reviews")})
          </p>
        ) : null}

        {salon.description ? (
          <div style={{ marginBottom: 20 }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, margin: "0 0 6px" }}>{t("salon.about")}</h3>
            <p style={{ margin: 0, fontSize: 14, color: "#473b42", lineHeight: 1.5 }}>
              {salon.description}
            </p>
          </div>
        ) : null}

        <div style={{ marginBottom: 24 }}>
          <h3 style={{ fontSize: 17, fontWeight: 600, margin: "0 0 12px" }}>
            {t("salon.services")}
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {services.map((srv) => (
              <div
                key={srv.id}
                data-testid={`service-row-${srv.id}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: 12,
                  borderRadius: 12,
                  border: "1px solid #f0e6ec",
                  backgroundColor: "#ffffff",
                }}
              >
                <div>
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "#221319" }}>
                    {srv.name}
                  </p>
                  <p style={{ margin: "2px 0 0", fontSize: 13, color: "#6b5c65" }}>
                    ⏱️ {srv.duration_minutes} min
                  </p>
                </div>
                <div style={{ textAlign: "end" }}>
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "#7a1a4c" }}>
                    {srv.price_minor
                      ? `${(srv.price_minor / 100).toFixed(0)} MAD`
                      : t("salon.onRequest")}
                  </p>
                  <button
                    type="button"
                    onClick={() => onBookNow(salon.id, srv.id)}
                    style={{
                      marginTop: 4,
                      padding: "4px 10px",
                      borderRadius: 8,
                      border: "none",
                      backgroundColor: "#fbf2f6",
                      color: "#7a1a4c",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {t("salon.bookNow")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {staff.length ? (
          <div style={{ marginBottom: 24 }}>
            <h3 style={{ fontSize: 17, fontWeight: 600, margin: "0 0 12px" }}>
              {t("salon.staff")}
            </h3>
            <div style={{ display: "flex", gap: 10, overflowX: "auto" }}>
              {staff.map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 10,
                    backgroundColor: "#f7f1f4",
                    fontSize: 14,
                    fontWeight: 500,
                  }}
                >
                  {m.display_name}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {reviews.length ? (
          <div style={{ marginBottom: 24 }}>
            <h3 style={{ fontSize: 17, fontWeight: 600, margin: "0 0 12px" }}>
              {t("salon.reviews")}
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    backgroundColor: "#ffffff",
                    border: "1px solid #f0e6ec",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ fontWeight: 600, fontSize: 14 }}>
                      {rev.reviewer_name || "Client"}
                    </span>
                    <span style={{ color: "#d97706", fontSize: 13 }}>★ {rev.rating}</span>
                  </div>
                  {rev.comment ? (
                    <p style={{ margin: "6px 0 0", fontSize: 13, color: "#473b42" }}>
                      {rev.comment}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: "#ffffff",
          borderTop: "1px solid #f0e6ec",
          padding: "12px 16px",
          display: "flex",
          justifyContent: "center",
        }}
      >
        <button
          type="button"
          data-testid="book-now-main-btn"
          onClick={() => onBookNow(salon.id)}
          style={{
            width: "100%",
            maxWidth: 500,
            padding: 14,
            borderRadius: 12,
            backgroundColor: "#7a1a4c",
            color: "#ffffff",
            fontSize: 16,
            fontWeight: 600,
            border: "none",
            cursor: "pointer",
          }}
        >
          {t("salon.bookNow")}
        </button>
      </div>
    </div>
  );
}
