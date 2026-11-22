"use client";

import { LOCALES } from "@salonix/validation";
import { Check, ChevronDown, Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { switchLocaleAction } from "@/actions/locale";
import { usePathname } from "@/i18n/navigation";
import { stripLocale } from "@/lib/safe-redirect";
import { cn } from "@/lib/utils";

function LocaleOption({ value, current }: { value: (typeof LOCALES)[number]; current: boolean }) {
  const t = useTranslations("language");
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="locale"
      value={value}
      lang={value}
      dir={value === "ar" ? "rtl" : "ltr"}
      disabled={pending}
      aria-current={current ? "true" : undefined}
      data-testid={`locale-option-${value}`}
      className={cn(
        "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-start text-[0.9375rem] transition-colors hover:bg-surface-muted",
        current ? "font-semibold text-primary" : "text-foreground",
      )}
    >
      {t(`names.${value}`)}
      {current ? <Check aria-hidden="true" className="size-4" /> : null}
    </button>
  );
}

/**
 * Disclosure with one submit button per language. The Server Action stores the choice
 * (cookie + profile when signed in) and reopens the current page in the new language.
 */
export function LanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslations("language");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState(pathname);
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      // Keep the query string too (e.g. ?next= on the sign-in page).
      setPath(`${stripLocale(window.location.pathname)}${window.location.search}`);
    }
    setOpen((value) => !value);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        data-testid="language-switcher"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted"
      >
        <Globe aria-hidden="true" className="size-4.5 text-primary" />
        <span className="sr-only">{t("change", { language: t(`names.${locale}`) })}</span>
        <span aria-hidden="true">{t(`names.${locale}`)}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute end-0 top-full z-50 mt-2 w-52 rounded-xl border border-border bg-surface p-1.5 shadow-lifted"
      >
        <form action={switchLocaleAction}>
          <input type="hidden" name="path" value={path} />
          <ul className="space-y-0.5">
            {LOCALES.map((value) => (
              <li key={value}>
                <LocaleOption value={value} current={value === locale} />
              </li>
            ))}
          </ul>
        </form>
      </div>
    </div>
  );
}
