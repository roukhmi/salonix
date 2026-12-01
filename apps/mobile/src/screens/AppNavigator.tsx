import React, { useEffect, useState } from "react";
import { t, isRTL, subscribeLocale } from "../i18n";
import { useAuth } from "../hooks/use-auth";
import { useFavorites } from "../hooks/use-favorites";
import { ExploreScreen } from "./ExploreScreen";
import { SalonDetailsScreen } from "./SalonDetailsScreen";
import { BookingWizardScreen } from "./BookingWizardScreen";
import { BookingsScreen } from "./BookingsScreen";
import { FavoritesScreen } from "./FavoritesScreen";
import { ProfileScreen } from "./ProfileScreen";
import { AuthScreen } from "./AuthScreen";
import type { SalonSearchResult } from "../services/api";

export type TabKey = "explore" | "bookings" | "favorites" | "profile";

export function AppNavigator() {
  const [currentTab, setCurrentTab] = useState<TabKey>("explore");
  const [selectedSalonSlug, setSelectedSalonSlug] = useState<string | null>(null);
  const [wizardSalonId, setWizardSalonId] = useState<string | null>(null);
  const [preselectedServiceId, setPreselectedServiceId] = useState<string | undefined>();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [, setLocaleTicker] = useState(0);

  const auth = useAuth();
  const {
    favorites,
    isLoading: isFavLoading,
    isFavorite,
    toggleFavorite,
  } = useFavorites(auth.isAuthenticated);

  useEffect(() => {
    return subscribeLocale(() => {
      setLocaleTicker((v) => v + 1);
    });
  }, []);

  const rtl = isRTL();

  const handleSelectSalon = (salon: SalonSearchResult) => {
    setSelectedSalonSlug(salon.slug);
  };

  const handleBookNow = (salonId: string, serviceId?: string) => {
    if (!auth.isAuthenticated) {
      setShowAuthModal(true);
      return;
    }
    setPreselectedServiceId(serviceId);
    setWizardSalonId(salonId);
  };

  return (
    <div
      data-testid="mobile-app-root"
      style={{
        maxWidth: 480,
        margin: "0 auto",
        minHeight: "100vh",
        backgroundColor: "#faf5f8",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        direction: rtl ? "rtl" : "ltr",
      }}
    >
      {/* Content Area */}
      <main style={{ flex: 1, paddingBottom: 64 }}>
        {showAuthModal ? (
          <AuthScreen
            onSuccess={() => setShowAuthModal(false)}
            onCancel={() => setShowAuthModal(false)}
          />
        ) : wizardSalonId ? (
          <BookingWizardScreen
            salonId={wizardSalonId}
            preselectedServiceId={preselectedServiceId}
            onSuccess={() => {
              setWizardSalonId(null);
              setCurrentTab("bookings");
            }}
            onCancel={() => setWizardSalonId(null)}
          />
        ) : selectedSalonSlug ? (
          <SalonDetailsScreen
            slug={selectedSalonSlug}
            onBookNow={handleBookNow}
            onBack={() => setSelectedSalonSlug(null)}
          />
        ) : currentTab === "explore" ? (
          <ExploreScreen
            onSelectSalon={handleSelectSalon}
            isFavorite={isFavorite}
            onToggleFavorite={toggleFavorite}
          />
        ) : currentTab === "bookings" ? (
          <BookingsScreen
            isAuthenticated={auth.isAuthenticated}
            onSignInRequired={() => setShowAuthModal(true)}
          />
        ) : currentTab === "favorites" ? (
          <FavoritesScreen
            favorites={favorites}
            isLoading={isFavLoading}
            isAuthenticated={auth.isAuthenticated}
            onSelectSalon={handleSelectSalon}
            onToggleFavorite={toggleFavorite}
            onSignInRequired={() => setShowAuthModal(true)}
          />
        ) : (
          <ProfileScreen
            user={auth.user}
            isAuthenticated={auth.isAuthenticated}
            onSignInRequired={() => setShowAuthModal(true)}
            onSignOut={auth.signOut}
            onLanguageChange={() => {
              setLocaleTicker((v) => v + 1);
            }}
          />
        )}
      </main>

      {/* Bottom Tabs */}
      {!selectedSalonSlug && !wizardSalonId && !showAuthModal ? (
        <nav
          data-testid="bottom-tab-bar"
          style={{
            position: "fixed",
            bottom: 0,
            left: 0,
            right: 0,
            maxWidth: 480,
            margin: "0 auto",
            height: 60,
            backgroundColor: "#ffffff",
            borderTop: "1px solid #f0e6ec",
            display: "flex",
            justifyContent: "space-around",
            alignItems: "center",
            zIndex: 100,
            direction: rtl ? "rtl" : "ltr",
          }}
        >
          <button
            type="button"
            data-testid="tab-btn-explore"
            onClick={() => setCurrentTab("explore")}
            style={{
              background: "none",
              border: "none",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              color: currentTab === "explore" ? "#7a1a4c" : "#8a7b83",
              fontSize: 12,
              fontWeight: currentTab === "explore" ? 600 : 400,
              cursor: "pointer",
            }}
          >
            <span style={{ fontSize: 18 }}>🔍</span>
            <span>{t("tabs.explore")}</span>
          </button>

          <button
            type="button"
            data-testid="tab-btn-bookings"
            onClick={() => setCurrentTab("bookings")}
            style={{
              background: "none",
              border: "none",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              color: currentTab === "bookings" ? "#7a1a4c" : "#8a7b83",
              fontSize: 12,
              fontWeight: currentTab === "bookings" ? 600 : 400,
              cursor: "pointer",
            }}
          >
            <span style={{ fontSize: 18 }}>📅</span>
            <span>{t("tabs.bookings")}</span>
          </button>

          <button
            type="button"
            data-testid="tab-btn-favorites"
            onClick={() => setCurrentTab("favorites")}
            style={{
              background: "none",
              border: "none",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              color: currentTab === "favorites" ? "#7a1a4c" : "#8a7b83",
              fontSize: 12,
              fontWeight: currentTab === "favorites" ? 600 : 400,
              cursor: "pointer",
            }}
          >
            <span style={{ fontSize: 18 }}>❤️</span>
            <span>{t("tabs.favorites")}</span>
          </button>

          <button
            type="button"
            data-testid="tab-btn-profile"
            onClick={() => setCurrentTab("profile")}
            style={{
              background: "none",
              border: "none",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              color: currentTab === "profile" ? "#7a1a4c" : "#8a7b83",
              fontSize: 12,
              fontWeight: currentTab === "profile" ? 600 : 400,
              cursor: "pointer",
            }}
          >
            <span style={{ fontSize: 18 }}>👤</span>
            <span>{t("tabs.profile")}</span>
          </button>
        </nav>
      ) : null}
    </div>
  );
}
