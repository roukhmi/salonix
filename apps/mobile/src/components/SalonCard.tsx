import React from "react";
import { t, isRTL } from "../i18n";
import type { SalonSearchResult } from "../services/api";

export interface SalonCardProps {
  salon: SalonSearchResult;
  isFavorite: boolean;
  onPress: (salon: SalonSearchResult) => void;
  onToggleFavorite: (salon: SalonSearchResult) => void;
}

export function SalonCard({ salon, isFavorite, onPress, onToggleFavorite }: SalonCardProps) {
  const rtl = isRTL();

  return (
    <div
      data-testid={`salon-card-${salon.slug}`}
      onClick={() => onPress(salon)}
      style={{
        display: "flex",
        flexDirection: "column",
        borderRadius: 16,
        backgroundColor: "#ffffff",
        border: "1px solid #f0e6ec",
        overflow: "hidden",
        marginBottom: 16,
        cursor: "pointer",
        direction: rtl ? "rtl" : "ltr",
      }}
    >
      <div
        style={{
          position: "relative",
          height: 140,
          backgroundColor: "#f7f1f4",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {salon.cover_path ? (
          <img
            src={salon.cover_path}
            alt={salon.name}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <span style={{ color: "#8a7b83", fontSize: 14 }}>{salon.name}</span>
        )}
        <button
          type="button"
          aria-label={isFavorite ? t("favorites.remove") : t("favorites.title")}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(salon);
          }}
          style={{
            position: "absolute",
            top: 10,
            insetInlineEnd: 10,
            backgroundColor: "#ffffff",
            border: "none",
            borderRadius: "50%",
            width: 36,
            height: 36,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 18,
            cursor: "pointer",
            boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
          }}
        >
          {isFavorite ? "❤️" : "🤍"}
        </button>
      </div>

      <div style={{ padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "#221319" }}>
            {salon.name}
          </h3>
          {salon.rating_avg ? (
            <span style={{ fontSize: 13, fontWeight: 600, color: "#d97706" }}>
              ★ {salon.rating_avg.toFixed(1)} ({salon.rating_count})
            </span>
          ) : null}
        </div>

        <p style={{ margin: "4px 0 0", fontSize: 13, color: "#6b5c65" }}>
          {[
            salon.neighborhood_name_fr || salon.neighborhood_name_en,
            salon.city_name_fr || salon.city_name_en,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>

        {salon.min_price_minor ? (
          <p style={{ margin: "8px 0 0", fontSize: 14, fontWeight: 600, color: "#7a1a4c" }}>
            {t("salon.startingAt")} {(salon.min_price_minor / 100).toFixed(0)} MAD
          </p>
        ) : null}
      </div>
    </div>
  );
}
