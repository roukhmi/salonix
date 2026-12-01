import React from "react";
import { t, isRTL } from "../i18n";
import type { FavoriteSalon, SalonSearchResult } from "../services/api";
import { SalonCard } from "../components/SalonCard";

export interface FavoritesScreenProps {
  favorites: FavoriteSalon[];
  isLoading: boolean;
  onSelectSalon: (salon: SalonSearchResult) => void;
  onToggleFavorite: (salon: SalonSearchResult) => void;
  onSignInRequired: () => void;
  isAuthenticated: boolean;
}

export function FavoritesScreen({
  favorites,
  isLoading,
  onSelectSalon,
  onToggleFavorite,
  onSignInRequired,
  isAuthenticated,
}: FavoritesScreenProps) {
  const rtl = isRTL();

  if (!isAuthenticated) {
    return (
      <div
        data-testid="favorites-unauthenticated"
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
      data-testid="favorites-screen"
      style={{
        padding: 16,
        maxWidth: 600,
        margin: "0 auto",
        direction: rtl ? "rtl" : "ltr",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <h1 style={{ margin: "0 0 16px", fontSize: 22, fontWeight: 700, color: "#221319" }}>
        {t("favorites.title")}
      </h1>

      {isLoading ? (
        <p style={{ textAlign: "center", color: "#8a7b83" }}>...</p>
      ) : favorites.length === 0 ? (
        <p
          data-testid="empty-favorites"
          style={{ textAlign: "center", color: "#8a7b83", padding: "40px 0" }}
        >
          {t("favorites.empty")}
        </p>
      ) : (
        favorites.map((fav) => {
          const salonData: SalonSearchResult = {
            id: fav.id,
            slug: fav.slug,
            name: fav.name,
            cover_path: fav.cover_path,
            logo_path: fav.logo_path,
            rating_avg: fav.rating_avg,
            rating_count: fav.rating_count,
            min_price_minor: fav.min_price_minor,
            city_name_ar: fav.city_name_ar,
            city_name_fr: fav.city_name_fr,
            city_name_en: fav.city_name_en,
            neighborhood_name_ar: fav.neighborhood_name_ar,
            neighborhood_name_fr: fav.neighborhood_name_fr,
            neighborhood_name_en: fav.neighborhood_name_en,
            city_id: fav.city_id,
            city_slug: fav.city_slug,
            audience: fav.audience,
            category_slugs: fav.category_slugs,
            is_verified: fav.is_verified,
            total_count: 1,
          };
          return (
            <SalonCard
              key={fav.id}
              salon={salonData}
              isFavorite={true}
              onPress={onSelectSalon}
              onToggleFavorite={onToggleFavorite}
            />
          );
        })
      )}
    </div>
  );
}
