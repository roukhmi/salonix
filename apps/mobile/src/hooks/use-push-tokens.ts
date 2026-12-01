import { useState } from "react";
import { mobileApi } from "../services/api";

export function usePushTokens() {
  const [isRegistering, setIsRegistering] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const registerToken = async (token: string, platform: "ios" | "android") => {
    setIsRegistering(true);
    setError(null);
    try {
      await mobileApi.registerPushToken(token, platform);
      setIsRegistered(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to register push token";
      setError(message);
      throw err;
    } finally {
      setIsRegistering(false);
    }
  };

  return {
    registerToken,
    isRegistering,
    isRegistered,
    error,
  };
}
