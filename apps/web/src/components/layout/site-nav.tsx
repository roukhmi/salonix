"use client";

import type { Locale } from "@salonix/validation";
import { LogOut, Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { signOutAction } from "@/actions/auth";
import { buttonVariants } from "@/components/ui/button";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export interface NavItem {
  href:
    | "/sign-in"
    | "/sign-up"
    | "/account"
    | "/dashboard"
    | "/bookings"
    | "/favorites"
    | "/notifications"
    | "/admin";
  label: string;
  primary?: boolean;
}

interface NavProps {
  items: NavItem[];
  signedIn: boolean;
  locale: Locale;
}

function SignOutSubmit({ className }: { className?: string }) {
  const t = useTranslations("nav");
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={cn(buttonVariants({ variant: "ghost" }), "gap-2", className)}
    >
      <LogOut aria-hidden="true" className="rtl:-scale-x-100" />
      {t("signOut")}
    </button>
  );
}

/** Sign-out is a POST (Server Action), never a link. */
function SignOutForm({ locale, className }: { locale: Locale; className?: string }) {
  return (
    <form action={signOutAction}>
      <input type="hidden" name="locale" value={locale} />
      <SignOutSubmit className={className} />
    </form>
  );
}

function itemClassName(item: NavItem, extra?: string) {
  return cn(
    buttonVariants({ variant: item.primary ? "primary" : "ghost" }),
    !item.primary && "aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary",
    extra,
  );
}

/** Inline navigation from 1024 px. */
export function DesktopNav({ items, signedIn, locale }: NavProps) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  return (
    <nav aria-label={t("mainLabel")} className="hidden lg:block">
      <ul className="flex items-center gap-1">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className={itemClassName(item)}
            >
              {item.label}
            </Link>
          </li>
        ))}
        {signedIn ? (
          <li>
            <SignOutForm locale={locale} />
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

/** Menu button + panel below 1024 px. */
export function MobileNav({ items, signedIn, locale }: NavProps) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        data-testid="menu-button"
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
      >
        {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        <span className="sr-only">{open ? t("closeMenu") : t("openMenu")}</span>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full z-40 border-b border-border bg-background shadow-lifted"
      >
        <nav aria-label={t("mainLabel")} className="container-page py-3">
          <ul className="flex flex-col gap-1">
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={pathname === item.href ? "page" : undefined}
                  className={itemClassName(item, "w-full justify-start")}
                >
                  {item.label}
                </Link>
              </li>
            ))}
            {signedIn ? (
              <li>
                <SignOutForm locale={locale} className="w-full justify-start" />
              </li>
            ) : null}
          </ul>
        </nav>
      </div>
    </div>
  );
}
