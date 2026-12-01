"use client";

import type { ApiFailureCode } from "@salonix/api";
import { formatMoney, type BookingMode } from "@salonix/domain";
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  Check,
  CircleCheck,
  Clock,
  LoaderCircle,
  LogIn,
  RotateCcw,
  Send,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  createBookingAction,
  loadAvailableDatesAction,
  loadTimesAction,
  type CreateBookingResult,
  type TimeChoice,
} from "@/actions/booking";
import { ChoiceCard } from "@/components/forms/choice-card";
import { FieldError } from "@/components/forms/form-field";
import { useDurationLabel, usePriceLabel } from "@/components/marketplace/labels";
import { StaffAvatar } from "@/components/marketplace/salon-media";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import {
  BOOKING_STEPS,
  bookingTotals,
  bookPath,
  eligibleStaffIds,
  MAX_NOTE_LENGTH,
  MAX_SERVICES_PER_BOOKING,
  newIdempotencyKey,
  selectionFingerprint,
  type BookingStep,
  type ParsedBookParams,
  type SelectableService,
  type Selection,
} from "@/lib/booking-selection";
import { formatNumber } from "@/lib/format";
import { addDays, dayPeriod, formatLocalDate } from "@/lib/marketplace-format";
import { cn } from "@/lib/utils";
import { clearDraft, readDraft, writeDraft, type BookingAttempt } from "./booking-draft";
import { ChoiceChip } from "./choice-chip";

export interface WizardService extends SelectableService {
  name: string;
  description: string | null;
  categoryName: string | null;
}

export interface WizardStaff {
  id: string;
  name: string;
  avatarPath: string | null;
}

export interface WizardSalon {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  bookingMode: BookingMode;
  cancellationCutoffMinutes: number;
}

type Failure = ApiFailureCode | "NETWORK";
type Loadable<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; code: Failure };

const DATE_WINDOW_DAYS = 14;
/** Salons accept bookings at most 365 days ahead (salons.max_advance_days). */
const MAX_HORIZON_DAYS = 365;
/** Server answers that mean "pick another time": back to the time step with fresh times. */
const RESELECT_TIME: readonly ApiFailureCode[] = [
  "SLOT_UNAVAILABLE",
  "LEAD_TIME_VIOLATION",
  "OUTSIDE_WORKING_HOURS",
  "INVALID_START",
  "BEYOND_BOOKING_HORIZON",
  "STAFF_NOT_ELIGIBLE",
];

interface DoneState {
  status: "pending" | "confirmed";
  date: string;
  time: string;
}

/**
 * Booking flow (phase-3-contracts.md §5, BKA/BKM/CON-E2E): services → team member → date and
 * time → note and confirmation. Signing in is only asked at the confirmation step; the selection
 * travels in the URL and the note in sessionStorage. Each attempt has one idempotency key,
 * reused when the same request is retried.
 */
export function BookingWizard({
  salon,
  services,
  staff,
  today,
  signedIn,
  initial,
}: {
  salon: WizardSalon;
  services: WizardService[];
  staff: WizardStaff[];
  today: string;
  signedIn: boolean;
  initial: ParsedBookParams;
}) {
  const t = useTranslations("booking");
  const tErrors = useTranslations("apiErrors");
  const locale = useLocale();
  const price = usePriceLabel();
  const duration = useDurationLabel();
  const ids = useId();

  const [step, setStep] = useState<BookingStep>(initial.step);
  const [serviceIds, setServiceIds] = useState<string[]>(initial.selection.serviceIds);
  const [staffId, setStaffId] = useState<string | null>(initial.selection.staffId);
  const [date, setDate] = useState<string | null>(initial.selection.date);
  const [time, setTime] = useState<TimeChoice | null>(null);
  const [note, setNote] = useState(() => {
    if (typeof window === "undefined") return "";
    return readDraft(salon.id)?.note ?? "";
  });
  const [dates, setDates] = useState<Loadable<string[]>>({ status: "idle" });
  const [dateWindowEnd, setDateWindowEnd] = useState(today);
  const [loadingMoreDates, setLoadingMoreDates] = useState(false);
  const [times, setTimes] = useState<Loadable<TimeChoice[]>>({ status: "idle" });
  const [restoring, setRestoring] = useState(initial.step === "confirm");
  const [notice, setNotice] = useState<Failure | "TIME_GONE" | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<Failure | null>(null);
  const [done, setDone] = useState<DoneState | null>(null);

  const submittingRef = useRef(false);
  const attemptRef = useRef<BookingAttempt | null>(
    typeof window === "undefined" ? null : (readDraft(salon.id)?.attempt ?? null),
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  const availabilityKey = JSON.stringify([[...serviceIds].sort(), staffId]);
  const datesKey = useRef<string | null>(null);
  const timesSeq = useRef(0);
  const datesSeq = useRef(0);

  const selection: Selection = { serviceIds, staffId, date, startAt: time?.startAt ?? null };
  const selectedServices = services.filter((service) => serviceIds.includes(service.id));
  const eligible = eligibleStaffIds(services, serviceIds);
  const eligibleStaff = staff.filter((member) => eligible.includes(member.id));
  const totals = bookingTotals(services, serviceIds, salon.bookingMode);
  const staffName = staffId ? staff.find((member) => member.id === staffId)?.name : null;
  const signInHref = {
    pathname: "/sign-in",
    query: { next: bookPath(locale, salon.slug, selection) },
  } as const;
  const timesKey = date && serviceIds.length > 0 ? JSON.stringify([date, availabilityKey]) : null;
  const needTimes = step === "datetime" || restoring;

  // Move focus to the new step's heading (not on first render).
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const loadTimes = useCallback(
    async (forDate: string, ids: string[], forStaff: string | null) => {
      // Only the latest request may update the list (fast date changes).
      const seq = ++timesSeq.current;
      setTimes({ status: "loading" });
      let next: Loadable<TimeChoice[]>;
      try {
        const result = await loadTimesAction({
          salonId: salon.id,
          serviceIds: ids,
          staffId: forStaff,
          date: forDate,
          timezone: salon.timezone,
        });
        next = result.ok
          ? { status: "ready", data: result.times }
          : { status: "error", code: result.code };
      } catch {
        next = { status: "error", code: "NETWORK" };
      }
      if (seq === timesSeq.current) setTimes(next);
      return next;
    },
    [salon.id, salon.timezone],
  );

  const loadDates = useCallback(
    async (from: string, append: boolean) => {
      const seq = ++datesSeq.current;
      if (!append) setDates({ status: "loading" });
      else setLoadingMoreDates(true);
      try {
        const result = await loadAvailableDatesAction({
          salonId: salon.id,
          serviceIds,
          staffId,
          from,
          days: DATE_WINDOW_DAYS,
        });
        if (seq !== datesSeq.current) return;
        if (!result.ok) {
          if (!append) setDates({ status: "error", code: result.code });
          else setNotice(result.code);
          return;
        }
        setDateWindowEnd(addDays(from, DATE_WINDOW_DAYS));
        setDates((current) => ({
          status: "ready",
          data:
            append && current.status === "ready"
              ? [...current.data, ...result.dates.filter((d) => !current.data.includes(d))]
              : result.dates,
        }));
      } catch {
        if (seq !== datesSeq.current) return;
        if (!append) setDates({ status: "error", code: "NETWORK" });
        else setNotice("NETWORK");
      } finally {
        setLoadingMoreDates(false);
      }
    },
    [salon.id, serviceIds, staffId],
  );

  // Available dates for the current services and staff choice.
  useEffect(() => {
    if (step !== "datetime" && step !== "confirm") return;
    if (datesKey.current === availabilityKey) return;
    datesKey.current = availabilityKey;
    void loadDates(today, false);
  }, [step, availabilityKey, loadDates, today]);

  // Times of the chosen date (also re-checks a time restored from the URL).
  useEffect(() => {
    if (!timesKey || !needTimes || !date) return;
    let cancelled = false;
    // Async network hydration updates state only after a promise resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTimes(date, serviceIds, staffId).then((result) => {
      if (cancelled || !restoring) return;
      setRestoring(false);
      const wanted = initial.selection.startAt ? Date.parse(initial.selection.startAt) : NaN;
      const match =
        result.status === "ready"
          ? result.data.find((option) => Date.parse(option.startAt) === wanted)
          : undefined;
      if (match) {
        setTime(match);
      } else {
        setNotice("TIME_GONE");
        setStep("datetime");
      }
    });
    return () => {
      cancelled = true;
    };
    // timesKey covers the date, services and staff; `restoring` only matters on the first run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timesKey, needTimes]);

  function goTo(next: BookingStep) {
    setStepError(null);
    setSubmitError(null);
    if (next !== "datetime") setNotice(null);
    setStep(next);
  }

  function toggleService(id: string, checked: boolean) {
    const next = checked ? [...serviceIds, id] : serviceIds.filter((value) => value !== id);
    setServiceIds(next.slice(0, MAX_SERVICES_PER_BOOKING));
    setStepError(null);
    // A different selection means different availability.
    setDate(null);
    setTime(null);
    if (staffId && !eligibleStaffIds(services, next).includes(staffId)) setStaffId(null);
  }

  function chooseStaff(value: string) {
    setStaffId(value === "any" ? null : value);
    setDate(null);
    setTime(null);
  }

  function chooseDate(value: string) {
    setDate(value);
    setTime(null);
    setNotice(null);
  }

  function continueFromServices() {
    if (serviceIds.length === 0) {
      setStepError(t("errors.noService"));
      document.getElementById(`${ids}-services`)?.focus();
      return;
    }
    goTo("staff");
  }

  function continueFromDateTime() {
    if (!time) {
      setStepError(date ? t("errors.noTime") : t("errors.noDate"));
      return;
    }
    goTo("confirm");
  }

  function saveDraft() {
    writeDraft(salon.id, { note, attempt: attemptRef.current });
  }

  async function confirm() {
    if (submittingRef.current || !time || !date) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    const fingerprint = selectionFingerprint(selection, note);
    if (!attemptRef.current || attemptRef.current.fingerprint !== fingerprint) {
      attemptRef.current = { key: newIdempotencyKey(), fingerprint };
    }
    const attempt = attemptRef.current;
    writeDraft(salon.id, { note, attempt });

    let result: CreateBookingResult | null = null;
    try {
      result = await createBookingAction({
        salonId: salon.id,
        serviceIds,
        staffId,
        startAt: time.startAt,
        note,
        idempotencyKey: attempt.key,
      });
    } catch {
      result = null;
    }
    submittingRef.current = false;
    setSubmitting(false);

    if (result === null) {
      // The request may or may not have reached the server: retrying reuses the same key.
      setSubmitError("NETWORK");
      return;
    }
    if (result.ok) {
      attemptRef.current = null;
      clearDraft(salon.id);
      setDone({ status: result.booking.status, date, time: time.time });
      return;
    }
    if (RESELECT_TIME.includes(result.code)) {
      attemptRef.current = null;
      saveDraft();
      setTime(null);
      setStep("datetime");
      // Entering the time step reloads the times, without the slot that was just taken.
      setNotice(result.code);
      return;
    }
    setSubmitError(result.code);
  }

  if (done) {
    const confirmed = done.status === "confirmed";
    return (
      <section
        aria-labelledby="booking-done-title"
        data-testid="booking-done"
        data-status={done.status}
        className="mx-auto max-w-2xl rounded-3xl border border-border bg-surface p-6 text-center shadow-soft sm:p-10"
      >
        <span
          className={cn(
            "mx-auto inline-flex size-16 items-center justify-center rounded-full",
            confirmed
              ? "bg-success-soft text-success"
              : "bg-accent-soft text-accent-soft-foreground",
          )}
        >
          {confirmed ? (
            <CircleCheck aria-hidden="true" className="size-8" />
          ) : (
            <Send aria-hidden="true" className="size-7 rtl:-scale-x-100" />
          )}
        </span>
        <h2
          id="booking-done-title"
          ref={doneRef}
          tabIndex={-1}
          className="mt-5 text-display-lg font-semibold outline-none"
        >
          {confirmed ? t("done.confirmedTitle") : t("done.pendingTitle")}
        </h2>
        <p className="mt-3 text-lg text-muted-foreground">
          {t("done.when", {
            salon: salon.name,
            date: formatLocalDate(done.date, locale),
            time: done.time,
          })}
        </p>
        <p className="mt-3 text-muted-foreground">
          {confirmed ? t("done.confirmedText") : t("done.pendingText")}
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/bookings" className={buttonVariants({ size: "lg" })}>
            <CalendarCheck aria-hidden="true" />
            {t("done.myBookings")}
          </Link>
          <Link
            href={`/s/${salon.slug}`}
            className={buttonVariants({ variant: "secondary", size: "lg" })}
          >
            {t("done.backToSalon")}
          </Link>
        </div>
      </section>
    );
  }

  const stepIndex = BOOKING_STEPS.indexOf(step);
  const stepTitles: Record<BookingStep, string> = {
    services: t("steps.services"),
    staff: t("steps.staff"),
    datetime: t("steps.datetime"),
    confirm: t("steps.confirm"),
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
      <div className="min-w-0">
        <nav aria-label={t("stepsLabel")}>
          <ol className="grid grid-cols-4 gap-2" data-testid="booking-steps">
            {BOOKING_STEPS.map((value, index) => {
              const current = value === step;
              const reachable = index < stepIndex;
              const content = (
                <>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                      current
                        ? "bg-primary text-primary-foreground"
                        : reachable
                          ? "bg-primary-soft text-primary"
                          : "bg-surface-muted text-muted-foreground",
                    )}
                  >
                    {reachable ? <Check className="size-4" /> : formatNumber(index + 1, locale)}
                  </span>
                  <span className="hidden text-sm leading-tight font-medium sm:inline">
                    {stepTitles[value]}
                  </span>
                  <span className="sr-only sm:hidden">{stepTitles[value]}</span>
                </>
              );
              return (
                <li key={value} aria-current={current ? "step" : undefined}>
                  {reachable ? (
                    <button
                      type="button"
                      onClick={() => goTo(value)}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-start hover:bg-surface-muted"
                    >
                      {content}
                    </button>
                  ) : (
                    <span
                      className={cn(
                        "flex min-h-11 items-center gap-2 px-1",
                        !current && "text-muted-foreground",
                      )}
                    >
                      {content}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        <section
          key={step}
          aria-labelledby="step-title"
          className="mt-6 animate-step-in rounded-3xl border border-border bg-surface p-5 shadow-soft sm:p-8"
          data-testid={`step-${step}`}
        >
          <p className="text-sm font-semibold text-primary">
            {t("stepOf", {
              step: formatNumber(stepIndex + 1, locale),
              total: formatNumber(BOOKING_STEPS.length, locale),
            })}
          </p>
          <h2
            id="step-title"
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 text-display-lg font-semibold outline-none"
          >
            {stepTitles[step]}
          </h2>

          {step === "services" ? (
            <div className="mt-6 space-y-6">
              <fieldset
                id={`${ids}-services`}
                tabIndex={-1}
                aria-describedby={`${ids}-services-hint${stepError ? ` ${ids}-services-error` : ""}`}
                className="space-y-3 outline-none"
              >
                <legend className="sr-only">{t("steps.services")}</legend>
                <p id={`${ids}-services-hint`} className="text-sm text-muted-foreground">
                  {t("servicesHint", { max: formatNumber(MAX_SERVICES_PER_BOOKING, locale) })}
                </p>
                <ServiceGroups
                  services={services}
                  render={(service) => {
                    const checked = serviceIds.includes(service.id);
                    return (
                      <ChoiceCard
                        key={service.id}
                        type="checkbox"
                        name="services"
                        value={service.id}
                        checked={checked}
                        disabled={!checked && serviceIds.length >= MAX_SERVICES_PER_BOOKING}
                        onChange={(event) => toggleService(service.id, event.target.checked)}
                        title={service.name}
                        description={`${duration(service.durationMinutes)} · ${price(service.priceType, service.priceMinor, service.currency)}`}
                      />
                    );
                  }}
                />
                {stepError ? (
                  <FieldError id={`${ids}-services-error`}>{stepError}</FieldError>
                ) : null}
              </fieldset>
              <StepActions onNext={continueFromServices} nextLabel={t("continue")} />
            </div>
          ) : null}

          {step === "staff" ? (
            <div className="mt-6 space-y-6">
              <fieldset className="space-y-3">
                <legend className="sr-only">{t("steps.staff")}</legend>
                <ChoiceCard
                  type="radio"
                  name="staff"
                  value="any"
                  checked={staffId === null}
                  onChange={() => chooseStaff("any")}
                  title={t("anyStaff")}
                  description={t("anyStaffHint")}
                />
                {eligibleStaff.map((member) => (
                  <ChoiceCard
                    key={member.id}
                    type="radio"
                    name="staff"
                    value={member.id}
                    checked={staffId === member.id}
                    onChange={() => chooseStaff(member.id)}
                    icon={<StaffAvatar path={member.avatarPath} name={member.name} size="sm" />}
                    title={member.name}
                  />
                ))}
              </fieldset>
              <StepActions
                onBack={() => goTo("services")}
                backLabel={t("back")}
                onNext={() => goTo("datetime")}
                nextLabel={t("continue")}
              />
            </div>
          ) : null}

          {step === "datetime" ? (
            <div className="mt-6 space-y-8">
              {notice ? (
                <Alert
                  tone={notice === "TIME_GONE" ? "info" : "error"}
                  data-testid="booking-notice"
                >
                  {notice === "TIME_GONE"
                    ? t("timeGone")
                    : notice === "NETWORK"
                      ? t("errors.network")
                      : tErrors(notice)}
                </Alert>
              ) : null}

              <fieldset className="space-y-3" data-testid="dates">
                <legend className="text-lg font-semibold">{t("date")}</legend>
                {dates.status === "loading" || dates.status === "idle" ? (
                  <LoadingRow label={t("loadingDates")} />
                ) : dates.status === "error" ? (
                  <RetryAlert
                    message={dates.code === "NETWORK" ? t("errors.network") : tErrors(dates.code)}
                    retryLabel={t("retry")}
                    onRetry={() => void loadDates(today, false)}
                  />
                ) : (
                  <>
                    {dates.data.length === 0 ? (
                      <p className="text-muted-foreground" data-testid="no-dates">
                        {t("noDates", {
                          until: formatLocalDate(addDays(dateWindowEnd, -1), locale, {
                            day: "numeric",
                            month: "long",
                          }),
                        })}
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
                        {dates.data.map((value) => (
                          <ChoiceChip
                            key={value}
                            name="date"
                            value={value}
                            checked={date === value}
                            onChange={() => chooseDate(value)}
                            aria-label={formatLocalDate(value, locale)}
                            data-testid="date-option"
                          >
                            <span className="text-xs font-medium uppercase opacity-80">
                              {formatLocalDate(value, locale, { weekday: "short" })}
                            </span>
                            <span className="text-lg font-semibold">
                              {formatLocalDate(value, locale, { day: "numeric" })}
                            </span>
                            <span className="text-xs opacity-80">
                              {formatLocalDate(value, locale, { month: "short" })}
                            </span>
                          </ChoiceChip>
                        ))}
                      </div>
                    )}
                    {dateWindowEnd <= addDays(today, MAX_HORIZON_DAYS) ? (
                      <Button
                        variant="ghost"
                        onClick={() => void loadDates(dateWindowEnd, true)}
                        aria-busy={loadingMoreDates || undefined}
                        data-testid="later-dates"
                      >
                        {loadingMoreDates ? (
                          <LoaderCircle aria-hidden="true" className="animate-spin" />
                        ) : null}
                        {t("laterDates")}
                      </Button>
                    ) : null}
                  </>
                )}
              </fieldset>

              {date ? (
                <fieldset className="space-y-3" data-testid="times">
                  <legend className="text-lg font-semibold">
                    {t("timesFor", { date: formatLocalDate(date, locale) })}
                  </legend>
                  {times.status === "loading" || times.status === "idle" ? (
                    <LoadingRow label={t("loadingTimes")} />
                  ) : times.status === "error" ? (
                    <RetryAlert
                      message={times.code === "NETWORK" ? t("errors.network") : tErrors(times.code)}
                      retryLabel={t("retry")}
                      onRetry={() => void loadTimes(date, serviceIds, staffId)}
                    />
                  ) : times.data.length === 0 ? (
                    <p className="text-muted-foreground" data-testid="no-times">
                      {t("noTimes")}
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {(["morning", "afternoon", "evening"] as const).map((period) => {
                        const options = times.data.filter(
                          (option) => dayPeriod(option.time) === period,
                        );
                        if (options.length === 0) return null;
                        return (
                          <div key={period} role="group" aria-labelledby={`${ids}-${period}`}>
                            <p
                              id={`${ids}-${period}`}
                              className="mb-2 text-sm font-semibold text-muted-foreground"
                            >
                              {t(`periods.${period}`)}
                            </p>
                            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-6">
                              {options.map((option) => (
                                <ChoiceChip
                                  key={option.startAt}
                                  name="time"
                                  value={option.startAt}
                                  checked={time?.startAt === option.startAt}
                                  onChange={() => {
                                    setTime(option);
                                    setStepError(null);
                                  }}
                                  data-testid="time-option"
                                >
                                  <span dir="ltr" className="font-semibold">
                                    {option.time}
                                  </span>
                                </ChoiceChip>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </fieldset>
              ) : null}

              {stepError ? (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {stepError}
                </p>
              ) : null}
              <StepActions
                onBack={() => goTo("staff")}
                backLabel={t("back")}
                onNext={continueFromDateTime}
                nextLabel={t("continue")}
              />
            </div>
          ) : null}

          {step === "confirm" ? (
            <div className="mt-6 space-y-6">
              {restoring || !time || !date ? (
                <LoadingRow label={t("checkingTime")} />
              ) : (
                <>
                  <p className="flex items-start gap-2 rounded-xl bg-surface-muted p-4">
                    <Clock aria-hidden="true" className="mt-1 size-5 shrink-0 text-primary" />
                    <span>
                      <span className="block font-semibold" data-testid="confirm-when">
                        {t("summaryWhen", {
                          date: formatLocalDate(date, locale),
                          start: time.time,
                          end: time.endTime,
                        })}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {totals.mode === "automatic" ? t("modeAutomatic") : t("modeManual")}
                      </span>
                    </span>
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${ids}-note`}>
                      {t("note")}
                      <span className="ms-1.5 font-normal text-muted-foreground">
                        ({t("optional")})
                      </span>
                    </Label>
                    <textarea
                      id={`${ids}-note`}
                      value={note}
                      maxLength={MAX_NOTE_LENGTH}
                      rows={3}
                      onChange={(event) => setNote(event.target.value)}
                      aria-describedby={`${ids}-note-hint`}
                      className="block w-full rounded-xl border border-input bg-surface px-4 py-3 text-base text-foreground placeholder:text-muted-foreground hover:border-ink-800 focus-visible:border-primary"
                      placeholder={t("notePlaceholder")}
                    />
                    <p id={`${ids}-note-hint`} className="text-sm text-muted-foreground">
                      {t("noteHint", {
                        count: formatNumber(note.length, locale),
                        max: formatNumber(MAX_NOTE_LENGTH, locale),
                      })}
                    </p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {salon.cancellationCutoffMinutes > 0
                      ? t("cancellationPolicy", {
                          minutes: formatNumber(
                            Math.max(1, Math.round(salon.cancellationCutoffMinutes / 60)),
                            locale,
                          ),
                        })
                      : t("cancellationAnytime")}{" "}
                    {t("payAtSalon")}
                  </p>

                  {submitError ? (
                    <Alert tone="error" data-testid="booking-error">
                      {submitError === "NETWORK" ? t("errors.network") : tErrors(submitError)}
                      {submitError === "NOT_AUTHORIZED" ? (
                        <>
                          {" "}
                          <Link
                            href={signInHref}
                            onClick={saveDraft}
                            className="font-semibold underline underline-offset-4"
                          >
                            {t("signInToConfirm")}
                          </Link>
                        </>
                      ) : null}
                    </Alert>
                  ) : null}

                  {signedIn ? (
                    <Button
                      size="lg"
                      className="w-full sm:w-auto"
                      onClick={() => void confirm()}
                      aria-busy={submitting || undefined}
                      aria-disabled={submitting || undefined}
                      data-testid="confirm-booking"
                    >
                      {submitting ? (
                        <LoaderCircle aria-hidden="true" className="animate-spin" />
                      ) : submitError === "NETWORK" ? (
                        <RotateCcw aria-hidden="true" />
                      ) : (
                        <Check aria-hidden="true" />
                      )}
                      {submitting
                        ? t("submitting")
                        : submitError === "NETWORK"
                          ? t("retrySubmit")
                          : totals.mode === "automatic"
                            ? t("confirmBooking")
                            : t("sendRequest")}
                    </Button>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-border p-4">
                      <p className="text-sm text-muted-foreground">{t("signInHint")}</p>
                      <Link
                        href={signInHref}
                        onClick={saveDraft}
                        className={buttonVariants({ size: "lg" })}
                        data-testid="sign-in-to-confirm"
                      >
                        <LogIn aria-hidden="true" className="rtl:-scale-x-100" />
                        {t("signInToConfirm")}
                      </Link>
                    </div>
                  )}
                  <StepActions onBack={() => goTo("datetime")} backLabel={t("back")} />
                </>
              )}
            </div>
          ) : null}
        </section>
      </div>

      <aside aria-labelledby="summary-title" className="lg:sticky lg:top-24 lg:self-start">
        <div
          className="rounded-2xl border border-border bg-surface p-5 shadow-soft"
          data-testid="booking-summary"
        >
          <h2 id="summary-title" className="text-xl font-semibold">
            {t("summary")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{salon.name}</p>
          {selectedServices.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">{t("summaryEmpty")}</p>
          ) : (
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="font-semibold">{t("summaryServices")}</dt>
                <dd>
                  <ul className="mt-1 space-y-1">
                    {selectedServices.map((service) => (
                      <li key={service.id} className="flex justify-between gap-3">
                        <span className="min-w-0 break-words">{service.name}</span>
                        <span className="whitespace-nowrap text-muted-foreground">
                          {price(service.priceType, service.priceMinor, service.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-semibold">{t("summaryDuration")}</dt>
                <dd>{duration(totals.durationMinutes)}</dd>
              </div>
              {stepIndex >= 1 ? (
                <div className="flex justify-between gap-3">
                  <dt className="font-semibold">{t("summaryStaff")}</dt>
                  <dd className="text-end">{staffName ?? t("anyStaff")}</dd>
                </div>
              ) : null}
              {date && time ? (
                <div className="flex justify-between gap-3">
                  <dt className="font-semibold">{t("summaryDate")}</dt>
                  <dd className="text-end">
                    {formatLocalDate(date, locale, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}{" "}
                    <span dir="ltr">{time.time}</span>
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3 border-t border-border pt-3 text-base">
                <dt className="font-semibold">{t("summaryTotal")}</dt>
                <dd className="font-semibold" data-testid="summary-total">
                  {totals.onRequestOnly
                    ? t("priceAtSalon")
                    : totals.isMinimum
                      ? t("totalFrom", {
                          amount: formatMoney(totals.priceMinor, locale, totals.currency),
                        })
                      : formatMoney(totals.priceMinor, locale, totals.currency)}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </aside>
    </div>
  );
}

function ServiceGroups({
  services,
  render,
}: {
  services: WizardService[];
  render: (service: WizardService) => ReactNode;
}) {
  const groups: Array<{ title: string | null; services: WizardService[] }> = [];
  for (const service of services) {
    let group = groups.find((g) => g.title === service.categoryName);
    if (!group) {
      group = { title: service.categoryName, services: [] };
      groups.push(group);
    }
    group.services.push(service);
  }
  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <div key={group.title ?? ""} className="space-y-2">
          {groups.length > 1 && group.title ? (
            <p className="text-sm font-semibold text-muted-foreground">{group.title}</p>
          ) : null}
          <div className="grid gap-2.5">{group.services.map(render)}</div>
        </div>
      ))}
    </div>
  );
}

function StepActions({
  onBack,
  backLabel,
  onNext,
  nextLabel,
}: {
  onBack?: () => void;
  backLabel?: string;
  onNext?: () => void;
  nextLabel?: string;
}) {
  return (
    <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-between">
      {onBack ? (
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft aria-hidden="true" className="rtl:-scale-x-100" />
          {backLabel}
        </Button>
      ) : (
        <span />
      )}
      {onNext ? (
        <Button size="lg" onClick={onNext} data-testid="step-next">
          {nextLabel}
          <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
      ) : null}
    </div>
  );
}

function LoadingRow({ label }: { label: string }) {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {[0, 1, 2, 3, 4].map((n) => (
          <Skeleton key={n} className="h-14 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

function RetryAlert({
  message,
  retryLabel,
  onRetry,
}: {
  message: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <div className="space-y-3">
      <Alert tone="error">{message}</Alert>
      <Button variant="secondary" onClick={onRetry}>
        <RotateCcw aria-hidden="true" />
        {retryLabel}
      </Button>
    </div>
  );
}
