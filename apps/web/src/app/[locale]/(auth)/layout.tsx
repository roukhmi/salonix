import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { HeroArt } from "@/components/brand/arch-art";

/** Form column + a decorative brand panel from 1024 px. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  const t = useTranslations("auth.aside");
  return (
    <div className="container-page grid flex-1 gap-10 py-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-stretch lg:gap-14 lg:py-16">
      <div className="mx-auto w-full max-w-md lg:order-last lg:max-w-lg lg:self-center">
        {children}
      </div>
      <div className="inverse relative hidden overflow-hidden rounded-3xl bg-inverse p-10 text-inverse-foreground lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden="true" className="pattern-zellige-inverse absolute inset-0 opacity-70" />
        <HeroArt className="relative mx-auto max-w-[15rem]" />
        <div className="relative mt-10">
          <p className="font-display text-display-lg font-semibold">{t("title")}</p>
          <p className="mt-3 text-inverse-muted">{t("text")}</p>
        </div>
      </div>
    </div>
  );
}
