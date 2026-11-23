import { utcToZoned } from "@salonix/domain";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StatusView } from "@/components/errors/status-view";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page-locale";
import { parseBookParams } from "@/lib/booking-selection";
import { getSalonPage } from "@/lib/marketplace";
import { nameIn } from "@/lib/marketplace-types";
import { isSalonSlug, loadSalonPage } from "@/lib/salon-page";
import { getViewer } from "@/lib/viewer";
import { BookingWizard, type WizardService, type WizardStaff } from "./booking-wizard";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/s/[slug]/book">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const { slug } = await params;
  if (!isSalonSlug(slug)) return {};
  const result = await getSalonPage(slug);
  if (!result.ok) return {};
  const t = await getTranslations({ locale, namespace: "booking" });
  return { title: t("metaTitle", { salon: result.data.salon.name }), robots: { index: false } };
}

/** Booking flow (phase-3-contracts.md §5). Signing in is only required to confirm. */
export default async function BookPage({
  params,
  searchParams,
}: PageProps<"/[locale]/s/[slug]/book">) {
  const locale = await pageLocale(params);
  const { slug } = await params;
  const page = await loadSalonPage(slug);
  const { salon } = page;
  const t = await getTranslations({ locale, namespace: "booking" });
  const services = page.services ?? [];

  if (salon.status !== "published" || services.length === 0) {
    return (
      <StatusView
        title={t("unavailableTitle")}
        description={t("unavailableText")}
        action={
          <Link href={`/s/${salon.slug}`} className={buttonVariants({ size: "lg" })}>
            {t("backToSalon")}
          </Link>
        }
      />
    );
  }

  const wizardServices: WizardService[] = services.map((service) => ({
    id: service.id,
    name: service.name,
    description: service.description,
    categoryName: service.category ? nameIn(service.category, locale) : null,
    priceType: service.price_type,
    priceMinor: service.price_minor,
    currency: service.currency,
    durationMinutes: service.duration_minutes,
    bookingMode: service.booking_mode,
    staffIds: service.staff_ids ?? [],
  }));
  const wizardStaff: WizardStaff[] = (page.staff ?? []).map((member) => ({
    id: member.id,
    name: member.display_name,
    avatarPath: member.avatar_path,
  }));
  const viewer = await getViewer();
  const initial = parseBookParams(await searchParams, wizardServices);
  // "Today" in the salon's time zone, computed on the server (current time zone data).
  const today = utcToZoned(new Date(), salon.timezone).date;

  return (
    <div className="container-page py-8 lg:py-12">
      <Link
        href={`/s/${salon.slug}`}
        className="inline-flex min-h-11 items-center gap-2 rounded-md text-[0.9375rem] font-semibold text-primary underline-offset-4 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" />
        {t("backToSalonNamed", { salon: salon.name })}
      </Link>
      <h1 className="mt-3 mb-6 text-display-xl font-semibold break-words">
        {t("title", { salon: salon.name })}
      </h1>
      <BookingWizard
        salon={{
          id: salon.id,
          slug: salon.slug,
          name: salon.name,
          timezone: salon.timezone,
          bookingMode: salon.booking_mode,
          cancellationCutoffMinutes: salon.cancellation_cutoff_minutes,
        }}
        services={wizardServices}
        staff={wizardStaff}
        today={today}
        signedIn={viewer !== null}
        initial={initial}
      />
    </div>
  );
}
