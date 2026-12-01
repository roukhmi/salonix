import { utcToZoned, zonedTimeToUtc } from "@salonix/domain";
import type { Locale } from "@salonix/validation";
import { ArrowUpRight, CalendarDays, ImagePlus, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { pageLocale } from "@/i18n/page-locale";
import { salonMediaUrl } from "@/lib/media";
import { formatDate, formatNumber } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { requireViewer } from "@/lib/require-viewer";
import {
  addSalonHoursAction,
  addServiceAction,
  addStaffAction,
  addWalkInAction,
  assignServiceAction,
  changePublishingAction,
  newWalkInKey,
  removeSalonHoursAction,
  saveClientNotesAction,
  saveSalonSettingsAction,
  transitionDashboardBookingAction,
  uploadSalonImageAction,
} from "@/actions/dashboard";

type Salon = {
  id: string;
  name: string;
  slug: string;
  status: "draft" | "published" | "suspended";
  description: string | null;
  address_line: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  booking_mode: "manual" | "automatic";
  timezone: string;
  logo_path: string | null;
  cover_path: string | null;
};

type Staff = {
  id: string;
  display_name: string;
  bio: string | null;
  is_active: boolean;
  is_bookable: boolean;
};
type Service = {
  id: string;
  name: string;
  description: string | null;
  price_type: "fixed" | "starting_at" | "on_request";
  price_minor: number | null;
  currency: string;
  duration_minutes: number;
  buffer_minutes: number;
  is_active: boolean;
};
type SalonHours = { id: string; weekday: number; opens_at: string; closes_at: string };
type Assignment = { staff_id: string; service_id: string };
type Client = {
  id: string;
  display_name: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  first_visit_at: string | null;
  last_visit_at: string | null;
};
type Booking = {
  id: string;
  status: "pending" | "confirmed" | "rejected" | "cancelled" | "completed" | "no_show" | "expired";
  start_at: string;
  end_at: string;
  total_price_minor: number | null;
  currency: string;
  customer_note: string | null;
  staff: { display_name: string } | null;
  client: { display_name: string | null; phone: string | null } | null;
  booking_services: Array<{ service_name: string }>;
};

const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MANAGER_ROLES = new Set(["owner", "manager"]);
const NOTICE_KEYS = [
  "error",
  "saved",
  "serviceAdded",
  "staffAdded",
  "assignmentSaved",
  "hoursAdded",
  "hoursRemoved",
  "appointmentAdded",
  "transitionSaved",
  "clientSaved",
  "published",
  "unpublished",
  "imageSaved",
] as const;
type NoticeKey = (typeof NOTICE_KEYS)[number];
type DashboardBookingAction = "confirmed" | "rejected" | "cancelled" | "completed" | "no_show";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/dashboard/[salonId]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard.workspace" });
  return { title: t("title") };
}

export default async function SalonDashboardPage({
  params,
  searchParams,
}: PageProps<"/[locale]/dashboard/[salonId]">) {
  const locale = await pageLocale(params);
  const { salonId } = await params;
  if (!UUID.test(salonId)) notFound();
  const viewer = await requireViewer(locale, `/${locale}/dashboard/${salonId}`);
  const supabase = await createClient();
  const [{ data: membership }, { data: salon }] = await Promise.all([
    supabase
      .from("salon_members")
      .select("role")
      .eq("salon_id", salonId)
      .eq("user_id", viewer.id)
      .maybeSingle(),
    supabase
      .from("salons")
      .select(
        "id,name,slug,status,description,address_line,phone,whatsapp,email,booking_mode,timezone,logo_path,cover_path",
      )
      .eq("id", salonId)
      .maybeSingle(),
  ]);
  if (!membership || !salon) notFound();
  const canManage = MANAGER_ROLES.has(membership.role);
  const typedSalon = salon as Salon;
  const now = new Date();
  const localMonth = utcToZoned(now, typedSalon.timezone).date.slice(0, 7);
  const [yearText, monthText] = localMonth.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const monthStart = zonedTimeToUtc(
    `${year}-${String(month).padStart(2, "0")}-01`,
    "00:00",
    typedSalon.timezone,
  ).toISOString();
  const nextMonthStart = zonedTimeToUtc(
    `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`,
    "00:00",
    typedSalon.timezone,
  ).toISOString();

  const [
    servicesResult,
    staffResult,
    hoursResult,
    assignmentResult,
    clientsResult,
    upcomingResult,
    recentResult,
    monthCount,
    clientCount,
  ] = await Promise.all([
    supabase
      .from("services")
      .select(
        "id,name,description,price_type,price_minor,currency,duration_minutes,buffer_minutes,is_active",
      )
      .eq("salon_id", salonId)
      .is("deleted_at", null)
      .order("sort_order"),
    supabase
      .from("staff")
      .select("id,display_name,bio,is_active,is_bookable")
      .eq("salon_id", salonId)
      .is("deleted_at", null)
      .order("sort_order"),
    supabase
      .from("salon_hours")
      .select("id,weekday,opens_at,closes_at")
      .eq("salon_id", salonId)
      .order("weekday")
      .order("opens_at"),
    supabase.from("staff_services").select("staff_id,service_id").eq("salon_id", salonId),
    supabase
      .from("client_salon_profiles")
      .select("id,display_name,phone,email,notes,first_visit_at,last_visit_at")
      .eq("salon_id", salonId)
      .order("last_visit_at", { ascending: false })
      .limit(50),
    supabase
      .from("bookings")
      .select(
        "id,status,start_at,end_at,total_price_minor,currency,customer_note,staff:staff(display_name),client:client_salon_profiles(display_name,phone),booking_services(service_name)",
      )
      .eq("salon_id", salonId)
      .gte("start_at", now.toISOString())
      .order("start_at")
      .limit(50),
    supabase
      .from("bookings")
      .select(
        "id,status,start_at,end_at,total_price_minor,currency,customer_note,staff:staff(display_name),client:client_salon_profiles(display_name,phone),booking_services(service_name)",
      )
      .eq("salon_id", salonId)
      .lt("start_at", now.toISOString())
      .order("start_at", { ascending: false })
      .limit(30),
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("salon_id", salonId)
      .gte("start_at", monthStart)
      .lt("start_at", nextMonthStart),
    supabase
      .from("client_salon_profiles")
      .select("id", { count: "exact", head: true })
      .eq("salon_id", salonId),
  ]);

  const services = (servicesResult.data ?? []) as Service[];
  const staff = (staffResult.data ?? []) as Staff[];
  const hours = (hoursResult.data ?? []) as SalonHours[];
  const assignments = (assignmentResult.data ?? []) as Assignment[];
  const clients = (clientsResult.data ?? []) as Client[];
  const bookings = [
    ...((upcomingResult.data ?? []) as unknown as Booking[]),
    ...((recentResult.data ?? []) as unknown as Booking[]),
  ].sort((a, b) => b.start_at.localeCompare(a.start_at));
  const paramsResult = await searchParams;
  const noticeValue = typeof paramsResult.notice === "string" ? paramsResult.notice : "";
  const notice = (NOTICE_KEYS as readonly string[]).includes(noticeValue)
    ? (noticeValue as NoticeKey)
    : "";
  const t = await getTranslations({ locale, namespace: "dashboard.workspace" });
  const tSalon = await getTranslations({ locale, namespace: "salon" });
  const isManager = canManage;
  const imageLogo = salonMediaUrl(typedSalon.logo_path);
  const imageCover = salonMediaUrl(typedSalon.cover_path);
  const walkInKey = await newWalkInKey();

  return (
    <div className="container-page space-y-8 py-8 lg:py-12">
      <header className="flex flex-col gap-5 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary">{t("eyebrow")}</p>
          <h1 className="mt-2 text-display-lg font-semibold">{typedSalon.name}</h1>
          <p className="mt-2 text-muted-foreground">
            {t("role", { role: tSalon(`role.${membership.role}`) })} ·{" "}
            {tSalon(`status.${typedSalon.status}`)}
          </p>
        </div>
        {typedSalon.status === "published" ? (
          <a
            className={buttonVariants({ variant: "secondary" })}
            href={`/${locale}/s/${typedSalon.slug}`}
          >
            {t("viewProfile")} <ArrowUpRight aria-hidden="true" className="rtl:rotate-180" />
          </a>
        ) : null}
      </header>

      {notice ? (
        <p
          role={notice === "error" ? "alert" : "status"}
          className={
            notice === "error"
              ? "rounded-xl bg-destructive-soft p-4 text-sm text-destructive"
              : "rounded-xl bg-primary-soft p-4 text-sm text-primary"
          }
        >
          {t(`notices.${notice === "error" ? "error" : notice}`)}
        </p>
      ) : null}

      <nav aria-label={t("sectionsLabel")} className="flex gap-2 overflow-x-auto pb-2">
        {(
          [
            "settings",
            "services",
            "team",
            "hours",
            "calendar",
            "clients",
            "statistics",
            "publishing",
          ] as const
        ).map((section) => (
          <a
            key={section}
            className={buttonVariants({ variant: "secondary", size: "md", className: "shrink-0" })}
            href={`#${section}`}
          >
            {t(`sections.${section}`)}
          </a>
        ))}
      </nav>

      <section
        id="statistics"
        aria-labelledby="statistics-title"
        className="animate-rise space-y-4"
      >
        <h2 id="statistics-title" className="text-display-md font-semibold">
          {t("statisticsTitle")}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            icon={<CalendarDays aria-hidden="true" />}
            title={t("monthAppointments")}
            value={formatNumber(monthCount.count ?? 0, locale)}
          />
          <StatCard
            icon={<UsersRound aria-hidden="true" />}
            title={t("clientCount")}
            value={formatNumber(clientCount.count ?? 0, locale)}
          />
        </div>
      </section>

      <section id="settings" aria-labelledby="settings-title" className="animate-rise space-y-4">
        <h2 id="settings-title" className="text-display-md font-semibold">
          {t("settingsTitle")}
        </h2>
        <Card className="p-5 sm:p-7">
          {isManager ? (
            <form action={saveSalonSettingsAction} className="grid gap-5 md:grid-cols-2">
              <HiddenContext locale={locale} salonId={salonId} />
              <Field
                fieldId="salon-name"
                name="name"
                label={t("name")}
                defaultValue={typedSalon.name}
                required
              />
              <Field
                name="email"
                label={t("email")}
                type="email"
                defaultValue={typedSalon.email ?? ""}
              />
              <Field
                fieldId="salon-phone"
                name="phone"
                label={t("phone")}
                defaultValue={typedSalon.phone ?? ""}
                placeholder="+212…"
              />
              <Field
                name="whatsapp"
                label={t("whatsapp")}
                defaultValue={typedSalon.whatsapp ?? ""}
                placeholder="+212…"
              />
              <Field
                name="address"
                label={t("address")}
                defaultValue={typedSalon.address_line ?? ""}
              />
              <div className="space-y-2">
                <Label htmlFor="bookingMode">{t("bookingMode")}</Label>
                <NativeSelect
                  id="bookingMode"
                  name="bookingMode"
                  defaultValue={typedSalon.booking_mode}
                >
                  <option value="manual">{t("manual")}</option>
                  <option value="automatic">{t("automatic")}</option>
                </NativeSelect>
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="description">{t("description")}</Label>
                <textarea
                  id="description"
                  name="description"
                  maxLength={2000}
                  defaultValue={typedSalon.description ?? ""}
                  className="min-h-28 w-full rounded-xl border border-input bg-surface p-3 text-base"
                />
              </div>
              <div className="md:col-span-2">
                <Button type="submit">{t("save")}</Button>
              </div>
            </form>
          ) : (
            <p className="text-muted-foreground">{t("managerOnly")}</p>
          )}
        </Card>
        <Card className="grid gap-6 p-5 sm:grid-cols-2 sm:p-7">
          <ImageUpload
            locale={locale}
            salonId={salonId}
            kind="logo"
            title={t("logo")}
            url={imageLogo}
            canManage={isManager}
          />
          <ImageUpload
            locale={locale}
            salonId={salonId}
            kind="cover"
            title={t("cover")}
            url={imageCover}
            canManage={isManager}
          />
        </Card>
      </section>

      <section id="services" aria-labelledby="services-title" className="animate-rise space-y-4">
        <h2 id="services-title" className="text-display-md font-semibold">
          {t("servicesTitle")}
        </h2>
        <Card className="space-y-5 p-5 sm:p-7">
          {services.length ? (
            <ul className="divide-y divide-border">
              {services.map((service) => (
                <li
                  key={service.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="font-semibold">{service.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {t("duration", { minutes: formatNumber(service.duration_minutes, locale) })}
                    </p>
                  </div>
                  <p className="text-sm">
                    {service.price_type === "on_request"
                      ? t("onRequest")
                      : `${formatNumber((service.price_minor ?? 0) / 100, locale)} ${service.currency}`}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("emptyServices")}</p>
          )}
          {isManager ? (
            <form
              action={addServiceAction}
              className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2"
            >
              <HiddenContext locale={locale} salonId={salonId} />
              <Field fieldId="service-name" name="name" label={t("serviceName")} required />
              <Field
                name="duration"
                label={t("durationMinutes")}
                type="number"
                min="5"
                max="720"
                defaultValue="30"
                required
              />
              <div className="space-y-2">
                <Label htmlFor="servicePriceType">{t("priceType")}</Label>
                <NativeSelect id="servicePriceType" name="priceType" defaultValue="fixed">
                  <option value="fixed">{t("fixed")}</option>
                  <option value="starting_at">{t("startingAt")}</option>
                  <option value="on_request">{t("onRequest")}</option>
                </NativeSelect>
              </div>
              <Field
                name="price"
                label={t("priceMad")}
                type="number"
                min="0"
                step="1"
                defaultValue="0"
              />
              <Field
                name="buffer"
                label={t("bufferMinutes")}
                type="number"
                min="0"
                max="240"
                defaultValue="0"
              />
              <Field fieldId="service-description" name="description" label={t("description")} />
              <div className="sm:col-span-2">
                <Button type="submit">{t("addService")}</Button>
              </div>
            </form>
          ) : null}
        </Card>
      </section>

      <section id="team" aria-labelledby="team-title" className="animate-rise space-y-4">
        <h2 id="team-title" className="text-display-md font-semibold">
          {t("teamTitle")}
        </h2>
        <Card className="space-y-5 p-5 sm:p-7">
          {staff.length ? (
            <ul className="space-y-3">
              {staff.map((member) => (
                <li key={member.id} className="rounded-xl bg-surface-muted p-4">
                  <p className="font-semibold">{member.display_name}</p>
                  {member.bio ? (
                    <p className="mt-1 text-sm text-muted-foreground">{member.bio}</p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {services.map((service) => {
                      const linked = assignments.some(
                        (item) => item.staff_id === member.id && item.service_id === service.id,
                      );
                      return isManager ? (
                        <form key={service.id} action={assignServiceAction}>
                          <HiddenContext locale={locale} salonId={salonId} />
                          <input type="hidden" name="staffId" value={member.id} />
                          <input type="hidden" name="serviceId" value={service.id} />
                          <input type="hidden" name="unlink" value={String(linked)} />
                          <button
                            className={`min-h-10 rounded-full border px-3 text-sm ${linked ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface text-muted-foreground"}`}
                            type="submit"
                            aria-label={t(
                              linked ? "removeServiceFromStaff" : "assignServiceToStaff",
                              { staff: member.display_name, service: service.name },
                            )}
                          >
                            {linked ? `✓ ${service.name}` : `+ ${service.name}`}
                          </button>
                        </form>
                      ) : linked ? (
                        <span
                          key={service.id}
                          className="rounded-full bg-primary-soft px-3 py-2 text-sm text-primary"
                        >
                          {service.name}
                        </span>
                      ) : null;
                    })}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("emptyStaff")}</p>
          )}
          {isManager ? (
            <form
              action={addStaffAction}
              className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2"
            >
              <HiddenContext locale={locale} salonId={salonId} />
              <Field fieldId="staff-name" name="displayName" label={t("staffName")} required />
              <Field name="bio" label={t("bio")} />
              <div className="sm:col-span-2">
                <Button type="submit">{t("addStaff")}</Button>
              </div>
            </form>
          ) : null}
        </Card>
      </section>

      <section id="hours" aria-labelledby="hours-title" className="animate-rise space-y-4">
        <h2 id="hours-title" className="text-display-md font-semibold">
          {t("hoursTitle")}
        </h2>
        <Card className="space-y-5 p-5 sm:p-7">
          {hours.length ? (
            <ul className="divide-y divide-border">
              {hours.map((row) => {
                const weekday = WEEKDAYS[row.weekday - 1];
                if (!weekday) return null;
                return (
                  <li key={row.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="font-medium">{t(`weekdays.${weekday}`)}</span>
                    <span dir="ltr">
                      {row.opens_at.slice(0, 5)}–{row.closes_at.slice(0, 5)}
                    </span>
                    {isManager ? (
                      <form action={removeSalonHoursAction}>
                        <HiddenContext locale={locale} salonId={salonId} />
                        <input type="hidden" name="hoursId" value={row.id} />
                        <button className={buttonVariants({ variant: "link" })} type="submit">
                          {t("remove")}
                        </button>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("closedUntilConfigured")}</p>
          )}
          {isManager ? (
            <form
              action={addSalonHoursAction}
              className="grid gap-4 border-t border-border pt-5 sm:grid-cols-4"
            >
              <HiddenContext locale={locale} salonId={salonId} />
              <div className="space-y-2">
                <Label htmlFor="weekday">{t("weekday")}</Label>
                <NativeSelect id="weekday" name="weekday" defaultValue="1">
                  {WEEKDAYS.map((day, index) => (
                    <option key={day} value={index + 1}>
                      {t(`weekdays.${day}`)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Field
                name="opensAt"
                label={t("opensAt")}
                type="time"
                defaultValue="09:00"
                required
              />
              <Field
                name="closesAt"
                label={t("closesAt")}
                type="time"
                defaultValue="17:00"
                required
              />
              <div className="self-end">
                <Button type="submit">{t("addHours")}</Button>
              </div>
            </form>
          ) : null}
        </Card>
      </section>

      <section id="calendar" aria-labelledby="calendar-title" className="animate-rise space-y-4">
        <h2 id="calendar-title" className="text-display-md font-semibold">
          {t("calendarTitle")}
        </h2>
        <Card className="space-y-5 p-5 sm:p-7">
          {isManager && services.length && staff.length ? (
            <form
              action={addWalkInAction}
              className="grid gap-4 border-b border-border pb-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              <HiddenContext locale={locale} salonId={salonId} />
              <input type="hidden" name="idempotencyKey" value={walkInKey} />
              <Field name="clientName" label={t("clientName")} required />
              <Field
                fieldId="walkin-phone"
                name="clientPhone"
                label={t("phone")}
                placeholder="+212…"
              />
              <Field name="localDate" label={t("date")} type="date" required />
              <Field
                name="localTime"
                label={t("time", { timezone: typedSalon.timezone })}
                type="time"
                required
              />
              <div className="space-y-2">
                <Label htmlFor="walkin-staff">{t("staffName")}</Label>
                <NativeSelect id="walkin-staff" name="staffId" required defaultValue="">
                  <option value="" disabled>
                    {t("chooseStaff")}
                  </option>
                  {staff
                    .filter((member) => member.is_active && member.is_bookable)
                    .map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.display_name}
                      </option>
                    ))}
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label htmlFor="walkin-services">{t("servicesTitle")}</Label>
                <select
                  id="walkin-services"
                  name="serviceId"
                  multiple
                  required
                  size={Math.min(services.length, 4)}
                  className="min-h-24 w-full rounded-xl border border-input bg-surface p-3 text-base"
                >
                  {services
                    .filter((service) => service.is_active)
                    .map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.name}
                      </option>
                    ))}
                </select>
                <p className="text-sm text-muted-foreground">{t("selectMultipleHint")}</p>
              </div>
              <Field name="note" label={t("appointmentNote")} />
              <div className="self-end">
                <Button type="submit">{t("createAppointment")}</Button>
              </div>
            </form>
          ) : null}
          {bookings.length ? (
            <ul className="divide-y divide-border">
              {bookings.map((booking) => (
                <BookingRow
                  key={booking.id}
                  booking={booking}
                  locale={locale}
                  salonId={salonId}
                  timezone={typedSalon.timezone}
                  canManage={canManage}
                  canOperate={canManage || membership.role === "staff"}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("emptyAppointments")}</p>
          )}
        </Card>
      </section>

      <section id="clients" aria-labelledby="clients-title" className="animate-rise space-y-4">
        <h2 id="clients-title" className="text-display-md font-semibold">
          {t("clientsTitle")}
        </h2>
        <Card className="p-5 sm:p-7">
          {clients.length ? (
            <ul className="space-y-4">
              {clients.map((client) => (
                <li key={client.id} className="rounded-xl border border-border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{client.display_name || t("unnamedClient")}</p>
                      <p className="text-sm text-muted-foreground">
                        {client.phone || client.email || t("noContact")}
                      </p>
                    </div>
                    {client.last_visit_at ? (
                      <p className="text-sm text-muted-foreground">
                        {t("lastVisit", { date: formatDate(client.last_visit_at, locale) })}
                      </p>
                    ) : null}
                  </div>
                  <form
                    action={saveClientNotesAction}
                    className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
                  >
                    <HiddenContext locale={locale} salonId={salonId} />
                    <input type="hidden" name="clientId" value={client.id} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Label htmlFor={`notes-${client.id}`}>{t("privateNotes")}</Label>
                      <textarea
                        id={`notes-${client.id}`}
                        name="notes"
                        maxLength={2000}
                        defaultValue={client.notes ?? ""}
                        className="min-h-20 w-full rounded-xl border border-input bg-surface p-3 text-base"
                      />
                    </div>
                    <Button type="submit" variant="secondary">
                      {t("saveNotes")}
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("emptyClients")}</p>
          )}
        </Card>
      </section>

      <section
        id="publishing"
        aria-labelledby="publishing-title"
        className="animate-rise space-y-4"
      >
        <h2 id="publishing-title" className="text-display-md font-semibold">
          {t("publishingTitle")}
        </h2>
        <Card className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div>
            <p className="font-semibold">
              {t("publishStatus", { status: tSalon(`status.${typedSalon.status}`) })}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{t("publishHint")}</p>
          </div>
          {isManager && typedSalon.status !== "suspended" ? (
            <form action={changePublishingAction}>
              <HiddenContext locale={locale} salonId={salonId} />
              <input
                type="hidden"
                name="operation"
                value={typedSalon.status === "published" ? "unpublish" : "publish"}
              />
              <Button
                type="submit"
                variant={typedSalon.status === "published" ? "secondary" : "primary"}
              >
                {t(typedSalon.status === "published" ? "unpublish" : "publish")}
              </Button>
            </form>
          ) : typedSalon.status === "suspended" ? (
            <p className="text-sm text-muted-foreground">{t("suspendedHint")}</p>
          ) : null}
        </Card>
      </section>
    </div>
  );
}

function HiddenContext({ locale, salonId }: { locale: Locale; salonId: string }) {
  return (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="salonId" value={salonId} />
    </>
  );
}

function Field({
  name,
  label,
  type = "text",
  fieldId,
  ...props
}: { name: string; label: string; type?: string; fieldId?: string } & Omit<
  ComponentProps<typeof Input>,
  "name" | "type"
>) {
  const id = fieldId ?? `field-${name}`;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} type={type} {...props} />
    </div>
  );
}

function StatCard({ icon, title, value }: { icon: ReactNode; title: string; value: string }) {
  return (
    <Card className="flex items-center gap-4 p-5">
      <span className="inline-flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
        {icon}
      </span>
      <div>
        <p className="text-sm text-muted-foreground">{title}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      </div>
    </Card>
  );
}

async function ImageUpload({
  locale,
  salonId,
  kind,
  title,
  url,
  canManage,
}: {
  locale: Locale;
  salonId: string;
  kind: "logo" | "cover";
  title: string;
  url: string | null;
  canManage: boolean;
}) {
  const t = await getTranslations({ locale, namespace: "dashboard.workspace" });
  return (
    <div className="space-y-3">
      <h3 className="font-semibold">{title}</h3>
      {url ? (
        <div className="relative h-36 overflow-hidden rounded-xl border border-border">
          <Image
            src={url}
            alt={title}
            fill
            unoptimized
            sizes="(max-width: 640px) 100vw, 50vw"
            className="object-cover"
          />
        </div>
      ) : (
        <div className="flex h-36 items-center justify-center rounded-xl bg-surface-muted text-muted-foreground">
          <ImagePlus aria-hidden="true" className="size-8" />
        </div>
      )}
      {canManage ? (
        <form action={uploadSalonImageAction} encType="multipart/form-data" className="space-y-3">
          <HiddenContext locale={locale} salonId={salonId} />
          <input type="hidden" name="kind" value={kind} />
          <Input
            name="file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            aria-label={t("chooseImage", { name: title })}
          />
          <p className="text-sm text-muted-foreground">{t("imageLimit")}</p>
          <Button type="submit" variant="secondary">
            {t("upload")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

async function BookingRow({
  booking,
  locale,
  salonId,
  timezone,
  canManage,
  canOperate,
}: {
  booking: Booking;
  locale: Locale;
  salonId: string;
  timezone: string;
  canManage: boolean;
  canOperate: boolean;
}) {
  const t = await getTranslations({ locale, namespace: "dashboard.workspace" });
  const actions: DashboardBookingAction[] =
    booking.status === "pending"
      ? canManage
        ? ["confirmed", "rejected"]
        : []
      : booking.status === "confirmed"
        ? canManage
          ? ["completed", "no_show", "cancelled"]
          : canOperate
            ? ["completed", "no_show"]
            : []
        : [];
  return (
    <li className="animate-fade-in space-y-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold">
            {booking.client?.display_name || t("unnamedClient")} ·{" "}
            {booking.booking_services.map((service) => service.service_name).join(", ")}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDate(booking.start_at, locale, {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: timezone,
            })}{" "}
            · {booking.staff?.display_name ?? t("unknownStaff")}
          </p>
          {booking.customer_note ? (
            <p className="mt-1 text-sm">{t("customerNote", { note: booking.customer_note })}</p>
          ) : null}
        </div>
        <span className="rounded-full bg-surface-muted px-3 py-1 text-sm">
          {t(`bookingStatuses.${booking.status}`)}
        </span>
      </div>
      {actions.length ? (
        <div className="flex flex-wrap gap-2">
          {actions.map((status) => (
            <form
              key={status}
              action={transitionDashboardBookingAction}
              className="flex items-center gap-2"
            >
              <HiddenContext locale={locale} salonId={salonId} />
              <input type="hidden" name="bookingId" value={booking.id} />
              <input type="hidden" name="status" value={status} />
              {status === "cancelled" || status === "rejected" ? (
                <Input
                  name="reason"
                  maxLength={300}
                  placeholder={t("reasonRequired")}
                  aria-label={t("reasonFor", { action: t(`bookingActions.${status}`) })}
                  required
                />
              ) : (
                <input type="hidden" name="reason" value="" />
              )}
              <Button
                type="submit"
                variant={status === "cancelled" || status === "rejected" ? "secondary" : "primary"}
              >
                {t(`bookingActions.${status}`)}
              </Button>
            </form>
          ))}
        </div>
      ) : null}
    </li>
  );
}
