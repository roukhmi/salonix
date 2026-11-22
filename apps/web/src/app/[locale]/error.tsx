"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { StatusView } from "@/components/errors/status-view";
import { Button } from "@/components/ui/button";

/** Shown when a page fails unexpectedly; the header and navigation keep working. */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("errors");
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <StatusView
      title={t("boundaryTitle")}
      description={t("boundaryText")}
      action={
        <Button size="lg" onClick={reset}>
          <RotateCcw aria-hidden="true" />
          {t("retry")}
        </Button>
      }
    />
  );
}
