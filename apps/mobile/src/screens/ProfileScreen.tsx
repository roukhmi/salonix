import React, { useState } from "react";
import { t, isRTL, type SupportedLocale } from "../i18n";
import { LanguagePicker } from "../components/LanguagePicker";
import { usePushTokens } from "../hooks/use-push-tokens";
import type { User } from "@supabase/supabase-js";

export interface ProfileScreenProps {
  user: User | null;
  isAuthenticated: boolean;
  onSignInRequired: () => void;
  onSignOut: () => void;
  onLanguageChange?: (locale: SupportedLocale) => void;
}

export function ProfileScreen({
  user,
  isAuthenticated,
  onSignInRequired,
  onSignOut,
  onLanguageChange,
}: ProfileScreenProps) {
  const { registerToken, isRegistering, isRegistered } = usePushTokens();
  const [notificationMsg, setNotificationMsg] = useState<string | null>(null);
  const rtl = isRTL();

  const handleEnableNotifications = async () => {
    try {
      const mockToken = `ExponentPushToken[${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}]`;
      await registerToken(mockToken, "android");
      setNotificationMsg(t("notifications.registered"));
    } catch {
      setNotificationMsg(t("notifications.permissionDenied"));
    }
  };

  return (
    <div
      data-testid="profile-screen"
      style={{
        padding: 16,
        maxWidth: 600,
        margin: "0 auto",
        direction: rtl ? "rtl" : "ltr",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <h1 style={{ margin: "0 0 20px", fontSize: 22, fontWeight: 700, color: "#221319" }}>
        {t("profile.title")}
      </h1>

      {isAuthenticated && user ? (
        <div
          data-testid="user-info-card"
          style={{
            padding: 16,
            borderRadius: 12,
            backgroundColor: "#f7f1f4",
            marginBottom: 24,
          }}
        >
          <p style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 600, color: "#221319" }}>
            {user.user_metadata?.full_name || "Utilisateur"}
          </p>
          <p style={{ margin: 0, fontSize: 14, color: "#6b5c65" }}>{user.email}</p>
        </div>
      ) : (
        <div style={{ marginBottom: 24 }}>
          <p style={{ color: "#6b5c65", fontSize: 14, marginBottom: 12 }}>
            {t("profile.notSignedIn")}
          </p>
          <button
            type="button"
            data-testid="profile-signin-btn"
            onClick={onSignInRequired}
            style={{
              width: "100%",
              padding: 12,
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
      )}

      {/* Language */}
      <div style={{ marginBottom: 24 }}>
        <h3 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 600 }}>
          {t("profile.language")}
        </h3>
        <LanguagePicker onLanguageChange={onLanguageChange} />
      </div>

      {/* Notifications */}
      {isAuthenticated ? (
        <div style={{ marginBottom: 24 }}>
          <h3 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 600 }}>
            {t("profile.notifications")}
          </h3>
          <button
            type="button"
            data-testid="enable-push-btn"
            disabled={isRegistering || isRegistered}
            onClick={handleEnableNotifications}
            style={{
              padding: "10px 16px",
              borderRadius: 8,
              backgroundColor: isRegistered ? "#ecfdf5" : "#fbf2f6",
              color: isRegistered ? "#065f46" : "#7a1a4c",
              border: "1px solid #dcd1d7",
              fontWeight: 600,
              cursor: isRegistering || isRegistered ? "default" : "pointer",
            }}
          >
            {isRegistered
              ? `✓ ${t("profile.notificationsEnabled")}`
              : isRegistering
                ? "..."
                : "Activer les notifications"}
          </button>
          {notificationMsg ? (
            <p
              style={{
                margin: "6px 0 0",
                fontSize: 13,
                color: isRegistered ? "#065f46" : "#991b1b",
              }}
            >
              {notificationMsg}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Sign out */}
      {isAuthenticated ? (
        <button
          type="button"
          data-testid="profile-signout-btn"
          onClick={onSignOut}
          style={{
            width: "100%",
            padding: 12,
            borderRadius: 10,
            backgroundColor: "#fee2e2",
            color: "#991b1b",
            fontWeight: 600,
            border: "none",
            cursor: "pointer",
          }}
        >
          {t("auth.signOut")}
        </button>
      ) : null}
    </div>
  );
}
