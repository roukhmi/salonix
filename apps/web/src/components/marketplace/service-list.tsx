import { Clock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { nameIn, type SalonPageService } from "@/lib/marketplace-types";
import { useDurationLabel, usePriceLabel } from "./labels";

interface Group {
  key: string;
  title: string | null;
  services: SalonPageService[];
}

/** Services grouped by category, in the salon's order (MKT-06). */
export function ServiceList({
  services,
  salonSlug,
  bookable,
}: {
  services: SalonPageService[];
  salonSlug: string;
  bookable: boolean;
}) {
  const t = useTranslations("salonPage");
  const locale = useLocale();
  const price = usePriceLabel();
  const duration = useDurationLabel();

  const groups: Group[] = [];
  for (const service of services) {
    const key = service.category?.slug ?? "";
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = {
        key,
        title: service.category ? nameIn(service.category, locale) : null,
        services: [],
      };
      groups.push(group);
    }
    group.services.push(service);
  }
  const titled = groups.length > 1 || groups[0]?.title !== null;

  return (
    <div className="mt-5 space-y-8">
      {groups.map((group) => (
        <div key={group.key || "other"}>
          {titled ? (
            <h3 className="mb-3 text-lg font-semibold">{group.title ?? t("otherServices")}</h3>
          ) : null}
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {group.services.map((service) => (
              <li
                key={service.id}
                data-testid="service"
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
              >
                <div className="min-w-0">
                  <p className="font-semibold break-words">{service.name}</p>
                  {service.description ? (
                    <p className="mt-1 text-sm text-muted-foreground">{service.description}</p>
                  ) : null}
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-1" data-testid="service-duration">
                      <Clock aria-hidden="true" className="size-3.5" />
                      {duration(service.duration_minutes)}
                    </span>
                  </p>
                </div>
                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <p className="font-semibold whitespace-nowrap" data-testid="service-price">
                    {price(service.price_type, service.price_minor, service.currency)}
                  </p>
                  {bookable ? (
                    <Link
                      href={{ pathname: `/s/${salonSlug}/book`, query: { services: service.id } }}
                      className={buttonVariants({ variant: "secondary" })}
                      data-testid="service-book"
                    >
                      {t("choose")}
                      <span className="sr-only">{t("chooseFor", { service: service.name })}</span>
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
