import React, { useEffect, useState } from "react";
import { t, isRTL } from "../i18n";
import { mobileApi, type SalonSearchResult } from "../services/api";
import { SalonCard } from "../components/SalonCard";

export interface ExploreScreenProps {
  onSelectSalon: (salon: SalonSearchResult) => void;
  isFavorite: (salonId: string) => boolean;
  onToggleFavorite: (salon: SalonSearchResult) => void;
}

export function ExploreScreen({ onSelectSalon, isFavorite, onToggleFavorite }: ExploreScreenProps) {
  const [salons, setSalons] = useState<SalonSearchResult[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCity, setSelectedCity] = useState<string | undefined>();
  const [cities, setCities] = useState<Array<{ id: string; name_fr: string; name_ar: string }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const rtl = isRTL();

  useEffect(() => {
    mobileApi
      .getCities()
      .then(setCities)
      .catch(() => {});
  }, []);

  const loadSalons = async () => {
    setIsLoading(true);
    try {
      const results = await mobileApi.searchSalons({
        query: searchQuery || undefined,
        cityId: selectedCity || undefined,
      });
      setSalons(results);
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSalons();
  }, [searchQuery, selectedCity]);

  return (
    <div
      data-testid="explore-screen"
      style={{
        padding: 16,
        maxWidth: 600,
        margin: "0 auto",
        direction: rtl ? "rtl" : "ltr",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <header style={{ marginBottom: 20 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: "#7a1a4c" }}>
          {t("discovery.title")}
        </h1>
        <p style={{ margin: "4px 0 0", fontSize: 14, color: "#6b5c65" }}>
          {t("discovery.subtitle")}
        </p>
      </header>

      <div style={{ marginBottom: 16 }}>
        <input
          type="text"
          data-testid="search-input"
          placeholder={t("discovery.searchPlaceholder")}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            width: "100%",
            boxSizing: "border-box",
            padding: "12px 16px",
            borderRadius: 12,
            border: "1px solid #dcd1d7",
            backgroundColor: "#ffffff",
            fontSize: 15,
            direction: rtl ? "rtl" : "ltr",
          }}
        />
      </div>

      {cities.length ? (
        <div
          style={{
            display: "flex",
            gap: 8,
            overflowX: "auto",
            paddingBottom: 8,
            marginBottom: 16,
          }}
        >
          <button
            type="button"
            data-testid="city-chip-all"
            onClick={() => setSelectedCity(undefined)}
            style={{
              padding: "6px 12px",
              borderRadius: 20,
              fontSize: 13,
              border: !selectedCity ? "1px solid #7a1a4c" : "1px solid #dcd1d7",
              backgroundColor: !selectedCity ? "#7a1a4c" : "#ffffff",
              color: !selectedCity ? "#ffffff" : "#221319",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {t("discovery.viewAll")}
          </button>
          {cities.map((city) => {
            const isSelected = selectedCity === city.id;
            return (
              <button
                key={city.id}
                type="button"
                data-testid={`city-chip-${city.id}`}
                onClick={() => setSelectedCity(city.id)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 20,
                  fontSize: 13,
                  border: isSelected ? "1px solid #7a1a4c" : "1px solid #dcd1d7",
                  backgroundColor: isSelected ? "#7a1a4c" : "#ffffff",
                  color: isSelected ? "#ffffff" : "#221319",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {rtl ? city.name_ar : city.name_fr}
              </button>
            );
          })}
        </div>
      ) : null}

      <div>
        <h2 style={{ fontSize: 18, fontWeight: 600, color: "#221319", marginBottom: 12 }}>
          {t("discovery.popularSalons")}
        </h2>

        {isLoading ? (
          <p style={{ color: "#8a7b83", textAlign: "center" }}>...</p>
        ) : salons.length === 0 ? (
          <p
            data-testid="empty-salons"
            style={{ color: "#8a7b83", textAlign: "center", padding: "30px 0" }}
          >
            {t("discovery.emptyResults")}
          </p>
        ) : (
          salons.map((salon) => (
            <SalonCard
              key={salon.id}
              salon={salon}
              isFavorite={isFavorite(salon.id)}
              onPress={onSelectSalon}
              onToggleFavorite={onToggleFavorite}
            />
          ))
        )}
      </div>
    </div>
  );
}
