import React, { useState } from "react";
import { t, isRTL } from "../i18n";
import { useAuth } from "../hooks/use-auth";

export interface AuthScreenProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export function AuthScreen({ onSuccess, onCancel }: AuthScreenProps) {
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { signIn, signUp } = useAuth();
  const rtl = isRTL();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email || !email.includes("@")) {
      setError(t("auth.errors.invalidEmail"));
      return;
    }
    if (password.length < 8) {
      setError(t("auth.errors.shortPassword"));
      return;
    }
    if (mode === "signUp" && !fullName.trim()) {
      setError(t("auth.errors.requiredName"));
      return;
    }

    setIsLoading(true);
    try {
      if (mode === "signIn") {
        await signIn(email, password);
      } else {
        await signUp(email, password, fullName, phone);
      }
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("auth.errors.authFailed"));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      data-testid="auth-screen"
      style={{
        padding: 24,
        maxWidth: 450,
        margin: "20px auto",
        borderRadius: 16,
        backgroundColor: "#ffffff",
        border: "1px solid #f0e6ec",
        direction: rtl ? "rtl" : "ltr",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 20 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "#221319" }}>
          {mode === "signIn" ? t("auth.signIn") : t("auth.signUp")}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          style={{ border: "none", background: "none", fontSize: 16 }}
        >
          ✕
        </button>
      </div>

      {error ? (
        <div
          data-testid="auth-error-msg"
          style={{
            padding: 10,
            borderRadius: 8,
            backgroundColor: "#fee2e2",
            color: "#991b1b",
            marginBottom: 16,
          }}
        >
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {mode === "signUp" ? (
          <div>
            <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
              {t("auth.fullName")}
            </label>
            <input
              type="text"
              data-testid="fullname-input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: 10,
                borderRadius: 8,
                border: "1px solid #dcd1d7",
              }}
            />
          </div>
        ) : null}

        <div>
          <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
            {t("auth.email")}
          </label>
          <input
            type="email"
            data-testid="email-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: 10,
              borderRadius: 8,
              border: "1px solid #dcd1d7",
            }}
          />
        </div>

        <div>
          <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
            {t("auth.password")}
          </label>
          <input
            type="password"
            data-testid="password-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: 10,
              borderRadius: 8,
              border: "1px solid #dcd1d7",
            }}
          />
        </div>

        {mode === "signUp" ? (
          <div>
            <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
              {t("auth.phone")}
            </label>
            <input
              type="tel"
              data-testid="phone-input"
              placeholder="+212…"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: 10,
                borderRadius: 8,
                border: "1px solid #dcd1d7",
              }}
            />
          </div>
        ) : null}

        <button
          type="submit"
          data-testid="auth-submit-btn"
          disabled={isLoading}
          style={{
            marginTop: 8,
            padding: 12,
            borderRadius: 10,
            backgroundColor: "#7a1a4c",
            color: "#ffffff",
            fontWeight: 600,
            border: "none",
            cursor: isLoading ? "not-allowed" : "pointer",
          }}
        >
          {isLoading
            ? mode === "signIn"
              ? t("auth.signingIn")
              : t("auth.signingUp")
            : t("auth.submit")}
        </button>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setMode(mode === "signIn" ? "signUp" : "signIn");
          }}
          style={{
            background: "none",
            border: "none",
            color: "#7a1a4c",
            fontSize: 13,
            cursor: "pointer",
            marginTop: 6,
          }}
        >
          {mode === "signIn" ? t("auth.noAccount") : t("auth.hasAccount")}
        </button>
      </form>
    </div>
  );
}
