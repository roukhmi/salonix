"use client";

import {
  SEARCH_AUDIENCES,
  searchParamsFromFilters,
  type SearchAudience,
  type SearchFilters,
} from "@salonix/domain";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useRouter } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface SearchFormOptions {
  regions: Array<{ id: string; name: string; cities: Array<{ slug: string; name: string }> }>;
  salonCategories: Array<{ slug: string; name: string }>;
  serviceCategories: Array<{ slug: string; name: string }>;
  /** Neighbourhoods of the currently applied city (results page only). */
  neighborhoods?: Array<{ slug: string; name: string }>;
}

type Values = Omit<SearchFilters, "page">;

function valuesFromForm(form: HTMLFormElement): Values {
  const data = new FormData(form);
  const text = (name: string) => {
    const value = data.get(name);
    return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
  };
  const audience = text("audience");
  return {
    city: text("city"),
    neighborhood: text("neighborhood"),
    category: text("category"),
    service: text("service"),
    audience: (SEARCH_AUDIENCES as readonly string[]).includes(audience ?? "")
      ? (audience as SearchAudience)
      : undefined,
    q: text("q")?.replace(/\s+/g, " "),
  };
}

/**
 * Salon search (role="search"): a GET form to /{locale}/salons that also works without
 * JavaScript; with JavaScript it navigates to the canonical URL (no empty parameters).
 * `home` shows city, service and free text; `results` shows every filter.
 */
export function SearchForm({
  variant,
  options,
  values = {},
  className,
}: {
  variant: "home" | "results";
  options: SearchFormOptions | null;
  values?: Values;
  className?: string;
}) {
  const t = useTranslations("search");
  const tAudience = useTranslations("salon.audience");
  const tValidation = useTranslations("validation");
  const locale = useLocale();
  const router = useRouter();
  const id = useId();
  const [queryError, setQueryError] = useState<string>();
  const [city, setCity] = useState(values.city ?? "");
  const [pending, startTransition] = useTransition();
  const full = variant === "results";
  const neighborhoods = city && city === values.city ? (options?.neighborhoods ?? []) : [];

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = valuesFromForm(event.currentTarget);
    if (next.q !== undefined && next.q.length < 2) {
      setQueryError(tValidation("nameTooShort"));
      event.currentTarget.querySelector<HTMLInputElement>("input[name='q']")?.focus();
      return;
    }
    setQueryError(undefined);
    if (next.neighborhood && next.city !== values.city) delete next.neighborhood;
    const query = searchParamsFromFilters(next).toString();
    startTransition(() => router.push(query ? `/salons?${query}` : "/salons"));
  }

  return (
    <form
      role="search"
      aria-label={t("formLabel")}
      action={`/${locale}/salons`}
      method="get"
      noValidate
      onSubmit={onSubmit}
      data-testid={`search-form-${variant}`}
      className={cn(
        full ? "space-y-5" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr_auto]",
        className,
      )}
    >
      {options ? (
        <FormField id={`${id}-city`} label={t("city")}>
          {(control) => (
            <NativeSelect
              {...control}
              name="city"
              value={city}
              onChange={(event) => setCity(event.target.value)}
            >
              <option value="">{t("anyCity")}</option>
              {options.regions.map((region) => (
                <optgroup key={region.id} label={region.name}>
                  {region.cities.map((option) => (
                    <option key={option.slug} value={option.slug}>
                      {option.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </NativeSelect>
          )}
        </FormField>
      ) : null}

      {full && neighborhoods.length > 0 ? (
        <FormField id={`${id}-neighborhood`} label={t("neighborhood")}>
          {(control) => (
            <NativeSelect {...control} name="neighborhood" defaultValue={values.neighborhood ?? ""}>
              <option value="">{t("anyNeighborhood")}</option>
              {neighborhoods.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      ) : null}

      {options ? (
        <FormField id={`${id}-service`} label={t("service")}>
          {(control) => (
            <NativeSelect {...control} name="service" defaultValue={values.service ?? ""}>
              <option value="">{t("anyService")}</option>
              {options.serviceCategories.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      ) : null}

      {full && options ? (
        <FormField id={`${id}-category`} label={t("category")}>
          {(control) => (
            <NativeSelect {...control} name="category" defaultValue={values.category ?? ""}>
              <option value="">{t("anyCategory")}</option>
              {options.salonCategories.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      ) : null}

      {full ? (
        <FormField id={`${id}-audience`} label={t("audience")}>
          {(control) => (
            <NativeSelect {...control} name="audience" defaultValue={values.audience ?? ""}>
              <option value="">{t("anyAudience")}</option>
              {SEARCH_AUDIENCES.map((audience) => (
                <option key={audience} value={audience}>
                  {tAudience(audience)}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      ) : null}

      <FormField id={`${id}-q`} label={t("query")} error={queryError}>
        {(control) => (
          <Input
            {...control}
            name="q"
            type="search"
            maxLength={60}
            defaultValue={values.q ?? ""}
            placeholder={t("queryPlaceholder")}
            autoComplete="off"
            enterKeyHint="search"
          />
        )}
      </FormField>

      <div
        className={cn(full ? "flex flex-col gap-2" : "flex items-end sm:col-span-2 lg:col-span-1")}
      >
        <Button
          type="submit"
          size="lg"
          className="w-full"
          aria-busy={pending || undefined}
          data-testid="search-submit"
        >
          <Search aria-hidden="true" />
          {t("submit")}
        </Button>
      </div>
    </form>
  );
}

/** Shows the filter form below 1024 px on demand; always visible from 1024 px. */
export function FiltersDisclosure({
  activeCount,
  children,
}: {
  activeCount: number;
  children: ReactNode;
}) {
  const t = useTranslations("search");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const titleId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    toggle.current?.focus();
  }

  // Phones: the filters open as a bottom sheet (design system "Sheet") with scroll lock and Esc.
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div>
      <Button
        ref={toggle}
        variant="secondary"
        className="w-full lg:hidden"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(true)}
        data-testid="filters-toggle"
      >
        <SlidersHorizontal aria-hidden="true" />
        {activeCount > 0
          ? t("filtersWithCount", { count: formatNumber(activeCount, locale) })
          : t("filters")}
      </Button>
      {open ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 animate-fade-in bg-overlay lg:hidden"
          onClick={close}
        />
      ) : null}
      <div
        id={panelId}
        ref={panel}
        tabIndex={-1}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-labelledby={open ? titleId : undefined}
        // Applying the filters closes the sheet (the results update behind it).
        onSubmitCapture={() => setOpen(false)}
        className={cn(
          open
            ? "fixed inset-x-0 bottom-0 z-50 block max-h-[85dvh] animate-rise overflow-y-auto rounded-t-4xl bg-surface-raised p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-lg outline-none"
            : "hidden",
          "lg:static lg:z-auto lg:block lg:max-h-none lg:animate-none lg:overflow-visible lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none",
        )}
      >
        <div className="mb-3 flex items-center justify-between gap-3 lg:hidden">
          <span
            aria-hidden="true"
            className="absolute start-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-border-strong rtl:translate-x-1/2"
          />
          <h2 id={titleId} className="text-xl font-semibold">
            {t("filters")}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={t("closeFilters")}
            className="inline-flex size-11 items-center justify-center rounded-full hover:bg-surface-muted"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
