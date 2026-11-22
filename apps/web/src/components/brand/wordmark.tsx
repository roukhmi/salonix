import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Khatam } from "./khatam";

/** "Salonix" set in Fraunces next to the khatam mark. The name stays in Latin script. */
export function Wordmark({
  className,
  inverse = false,
}: {
  className?: string;
  inverse?: boolean;
}) {
  const t = useTranslations("common");
  return (
    <span
      lang="en"
      dir="ltr"
      className={cn(
        "inline-flex items-center gap-2 font-[family-name:var(--font-fraunces)] text-[1.375rem] leading-none font-semibold tracking-[-0.02em]",
        inverse ? "text-inverse-foreground" : "text-foreground",
        className,
      )}
    >
      <Khatam
        className={cn("size-6", inverse ? "text-inverse-accent" : "text-primary")}
        style={{ ["--khatam-center" as string]: inverse ? "var(--inverse)" : "var(--background)" }}
      />
      {t("brand")}
    </span>
  );
}
