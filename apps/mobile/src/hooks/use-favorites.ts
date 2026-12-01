import { useCallback, useEffect, useState } from "react";
import { mobileApi, type FavoriteSalon } from "../services/api";

export function useFavorites(isAuthenticated: boolean) {
  const [favorites, setFavorites] = useState<FavoriteSalon[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  const fetchFavorites = useCallback(async () => {
    if (!isAuthenticated) {
      setFavorites([]);
      setFavoriteIds(new Set());
      return;
    }
    setIsLoading(true);
    try {
      const data = await mobileApi.getMyFavorites();
      setFavorites(data);
      setFavoriteIds(new Set(data.map((item) => item.id)));
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchFavorites();
  }, [fetchFavorites]);

  const toggleFavorite = async (salon: { id: string; name: string; slug: string }) => {
    const isCurrentlyFavorite = favoriteIds.has(salon.id);
    const nextFavorite = !isCurrentlyFavorite;

    // Optimistic update
    setFavoriteIds((prev) => {
      const updated = new Set(prev);
      if (nextFavorite) updated.add(salon.id);
      else updated.delete(salon.id);
      return updated;
    });

    try {
      await mobileApi.toggleFavorite(salon.id, nextFavorite);
      await fetchFavorites();
    } catch (err) {
      // Revert on failure
      setFavoriteIds((prev) => {
        const reverted = new Set(prev);
        if (isCurrentlyFavorite) reverted.add(salon.id);
        else reverted.delete(salon.id);
        return reverted;
      });
      throw err;
    }
  };

  const isFavorite = useCallback((salonId: string) => favoriteIds.has(salonId), [favoriteIds]);

  return {
    favorites,
    isLoading,
    isFavorite,
    toggleFavorite,
    refresh: fetchFavorites,
  };
}
