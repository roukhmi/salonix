import type { Locale } from "@salonix/validation";
import { Flag } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { reportContentAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const REASONS = ["spam", "inappropriate", "fake", "harassment", "other"] as const;

/**
 * "Report" disclosure for signed-in visitors (Phase 6): sends a content report to the moderators.
 * Works without JavaScript (<details> + a Server Action form).
 */
export async function ReportForm({
  locale,
  targetType,
  targetId,
  returnTo,
  className,
}: {
  locale: Locale;
  targetType: "salon" | "review";
  targetId: string;
  returnTo: string;
  className?: string;
}) {
  const t = await getTranslations({ locale, namespace: "report" });
  const id = `report-${targetType}-${targetId}`;
  return (
    <details className={cn("group", className)} data-testid={`report-${targetType}`}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
        <Flag aria-hidden="true" className="size-4" />
        {targetType === "salon" ? t("salon") : t("review")}
      </summary>
      <form
        action={reportContentAction}
        className="mt-3 animate-rise space-y-3 rounded-xl border border-border bg-surface p-4"
      >
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="targetType" value={targetType} />
        <input type="hidden" name="targetId" value={targetId} />
        <input type="hidden" name="returnTo" value={returnTo} />
        <div className="space-y-1">
          <label htmlFor={`${id}-reason`} className="block text-sm font-medium">
            {t("reasonLabel")}
          </label>
          <select
            id={`${id}-reason`}
            name="reason"
            required
            defaultValue=""
            className="min-h-11 w-full rounded-xl border border-input bg-surface px-3"
          >
            <option value="" disabled>
              {t("chooseReason")}
            </option>
            {REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {t(`reasons.${reason}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-details`} className="block text-sm font-medium">
            {t("detailsLabel")}
          </label>
          <textarea
            id={`${id}-details`}
            name="details"
            maxLength={1000}
            rows={3}
            className="w-full rounded-xl border border-input bg-surface p-3 text-base"
          />
        </div>
        <Button type="submit" variant="secondary">
          {t("submit")}
        </Button>
      </form>
    </details>
  );
}
