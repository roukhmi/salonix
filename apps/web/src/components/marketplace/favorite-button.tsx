"use client";

import type { ApiFailureCode } from "@salonix/api";
import { Heart, LoaderCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { setFavoriteAction } from "@/actions/marketplace";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Favourite toggle (MKT-08/09): a pressed-state button for signed-in users; for visitors, a link
 * to sign in that comes back to this page.
 */
export function FavoriteButton({
  salonId,
  salonName,
  initialFavorite,
  signedIn,
  returnPath,
  compact = false,
}: {
  salonId: string;
  salonName: string;
  initialFavorite: boolean;
  signedIn: boolean;
  /** Locale-less path to come back to after signing in. */
  returnPath: string;
  compact?: boolean;
}) {
  const t = useTranslations("favorites");
  const tErrors = useTranslations("apiErrors");
  const locale = useLocale();
  const [favorite, setFavorite] = useState(initialFavorite);
  const [error, setError] = useState<ApiFailureCode>();
  const [pending, startTransition] = useTransition();
  // A stable name; the state is conveyed by aria-pressed (and the filled heart).
  const label = compact ? t("buttonFor", { name: salonName }) : undefined;
  const className = cn(
    buttonVariants({ variant: "secondary", size: compact ? "icon" : "md" }),
    favorite && "border-primary/40 bg-primary-soft text-primary hover:bg-primary-soft",
  );

  if (!signedIn) {
    return (
      <Link
        href={{ pathname: "/sign-in", query: { next: `/${locale}${returnPath}` } }}
        className={className}
        aria-label={compact ? t("buttonFor", { name: salonName }) : undefined}
        data-testid="favorite-sign-in"
      >
        <Heart aria-hidden="true" />
        {compact ? null : t("button")}
      </Link>
    );
  }

  function toggle() {
    // Ignored while saving (not disabled, so keyboard focus stays on the button).
    if (pending) return;
    const next = !favorite;
    setError(undefined);
    setFavorite(next);
    startTransition(async () => {
      const result = await setFavoriteAction({ salonId, favorite: next, locale }).catch(() => ({
        ok: false as const,
        code: "UNKNOWN" as const,
      }));
      if (!result.ok) {
        setFavorite(!next);
        setError(result.code);
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={toggle}
        aria-busy={pending || undefined}
        aria-pressed={favorite}
        aria-label={label}
        data-testid="favorite-toggle"
        className={className}
      >
        {pending ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          <Heart aria-hidden="true" className={cn(favorite && "fill-current")} />
        )}
        {compact ? null : t("button")}
      </button>
      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {tErrors(error)}
        </p>
      ) : null}
    </div>
  );
}
