// Notification e-mails in Arabic, French and English (docs/database/phase-2-contracts.md §5).
// Dates come from payload.start_local, the salon wall-clock time computed by Postgres: no time
// zone conversion happens here (the Edge Runtime's tz data may be older than Postgres's).

export type Locale = "ar" | "fr" | "en";

export type NotificationType =
  | "booking_requested"
  | "booking_confirmed"
  | "booking_rejected"
  | "booking_cancelled"
  | "booking_expired"
  | "booking_reminder"
  | "booking_completed";

export interface NotificationPayload {
  booking_id?: string;
  status?: string;
  salon_name?: string;
  salon_slug?: string;
  start_at?: string;
  end_at?: string;
  timezone?: string;
  start_local?: string;
  services?: string[];
  client_name?: string;
  reason?: string;
  reminder?: "24h" | "2h" | string;
  audience?: "customer" | "salon" | string;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

interface Context {
  salon: string;
  client: string;
  when: string;
  services: string;
  reason: string | null;
  reminder: string | undefined;
}

type Lines = (string | null)[];
type Template = (c: Context) => { subject: string; lines: Lines };
type Catalogue = Partial<Record<NotificationType, { customer?: Template; salon?: Template }>> & {
  fallback: Template;
  footer: string;
};

const INTL_LOCALES: Record<Locale, string> = { ar: "ar-MA", fr: "fr-MA", en: "en-GB" };

const START_LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Formats the salon wall-clock time without any time zone math (UTC is only a carrier). */
export function formatStartLocal(startLocal: string | undefined, locale: Locale): string {
  const match = START_LOCAL.exec(startLocal ?? "");
  if (!match) return startLocal ?? "";
  const [, year, month, day, hour, minute] = match.map(Number);
  const carrier = new Date(Date.UTC(year!, month! - 1, day!, hour!, minute!));
  return new Intl.DateTimeFormat(INTL_LOCALES[locale], {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    numberingSystem: "latn",
  }).format(carrier);
}

const fr: Catalogue = {
  booking_requested: {
    customer: (c) => ({
      subject: `Demande envoyée à ${c.salon}`,
      lines: [
        `Votre demande de rendez-vous chez ${c.salon} pour le ${c.when} est bien envoyée.`,
        "Le salon doit la confirmer : nous vous écrirons dès qu’il aura répondu.",
      ],
    }),
    salon: (c) => ({
      subject: `Nouvelle demande de rendez-vous : ${c.client}`,
      lines: [
        `${c.client} demande un rendez-vous le ${c.when} (${c.services}).`,
        "Confirmez ou refusez la demande depuis votre tableau de bord Salonix.",
      ],
    }),
  },
  booking_confirmed: {
    customer: (c) => ({
      subject: `Rendez-vous confirmé chez ${c.salon}`,
      lines: [
        `Votre rendez-vous chez ${c.salon} est confirmé pour le ${c.when} (${c.services}).`,
        "À bientôt !",
      ],
    }),
    salon: (c) => ({
      subject: `Nouveau rendez-vous : ${c.client}`,
      lines: [`${c.client} a réservé le ${c.when} (${c.services}).`],
    }),
  },
  booking_rejected: {
    customer: (c) => ({
      subject: `Demande non acceptée par ${c.salon}`,
      lines: [
        `${c.salon} ne peut pas vous recevoir le ${c.when}.`,
        c.reason ? `Motif : ${c.reason}` : null,
        "Vous pouvez choisir un autre créneau sur Salonix.",
      ],
    }),
  },
  booking_cancelled: {
    customer: (c) => ({
      subject: `Rendez-vous annulé par ${c.salon}`,
      lines: [
        `Votre rendez-vous du ${c.when} chez ${c.salon} a été annulé par le salon.`,
        c.reason ? `Motif : ${c.reason}` : null,
      ],
    }),
    salon: (c) => ({
      subject: `Rendez-vous annulé : ${c.client}`,
      lines: [`${c.client} a annulé son rendez-vous du ${c.when} (${c.services}).`],
    }),
  },
  booking_expired: {
    customer: (c) => ({
      subject: `Demande expirée : ${c.salon}`,
      lines: [
        `${c.salon} n’a pas répondu à temps à votre demande pour le ${c.when}.`,
        "Le créneau est libéré : vous pouvez faire une nouvelle demande.",
      ],
    }),
    salon: (c) => ({
      subject: `Demande expirée : ${c.client}`,
      lines: [`La demande de ${c.client} pour le ${c.when} a expiré sans réponse.`],
    }),
  },
  booking_reminder: {
    customer: (c) => ({
      subject:
        c.reminder === "2h"
          ? `Rappel : rendez-vous dans 2 heures chez ${c.salon}`
          : `Rappel : rendez-vous demain chez ${c.salon}`,
      lines: [`Votre rendez-vous chez ${c.salon} est prévu le ${c.when} (${c.services}).`],
    }),
  },
  booking_completed: {
    customer: (c) => ({
      subject: `Merci de votre visite chez ${c.salon}`,
      lines: [`Merci d’avoir choisi ${c.salon}. À bientôt !`],
    }),
  },
  fallback: (c) => ({
    subject: `Mise à jour de votre rendez-vous : ${c.salon}`,
    lines: [`Votre rendez-vous du ${c.when} chez ${c.salon} a été mis à jour.`],
  }),
  footer: "Salonix — salons de coiffure et de beauté au Maroc",
};

const en: Catalogue = {
  booking_requested: {
    customer: (c) => ({
      subject: `Request sent to ${c.salon}`,
      lines: [
        `Your appointment request at ${c.salon} for ${c.when} has been sent.`,
        "The salon needs to confirm it: we’ll e-mail you as soon as they reply.",
      ],
    }),
    salon: (c) => ({
      subject: `New appointment request: ${c.client}`,
      lines: [
        `${c.client} is requesting an appointment on ${c.when} (${c.services}).`,
        "Accept or decline it from your Salonix dashboard.",
      ],
    }),
  },
  booking_confirmed: {
    customer: (c) => ({
      subject: `Appointment confirmed at ${c.salon}`,
      lines: [
        `Your appointment at ${c.salon} is confirmed for ${c.when} (${c.services}).`,
        "See you soon!",
      ],
    }),
    salon: (c) => ({
      subject: `New appointment: ${c.client}`,
      lines: [`${c.client} booked ${c.when} (${c.services}).`],
    }),
  },
  booking_rejected: {
    customer: (c) => ({
      subject: `Request declined by ${c.salon}`,
      lines: [
        `${c.salon} can’t see you on ${c.when}.`,
        c.reason ? `Reason: ${c.reason}` : null,
        "You can choose another time on Salonix.",
      ],
    }),
  },
  booking_cancelled: {
    customer: (c) => ({
      subject: `Appointment cancelled by ${c.salon}`,
      lines: [
        `Your appointment on ${c.when} at ${c.salon} was cancelled by the salon.`,
        c.reason ? `Reason: ${c.reason}` : null,
      ],
    }),
    salon: (c) => ({
      subject: `Appointment cancelled: ${c.client}`,
      lines: [`${c.client} cancelled their appointment on ${c.when} (${c.services}).`],
    }),
  },
  booking_expired: {
    customer: (c) => ({
      subject: `Request expired: ${c.salon}`,
      lines: [
        `${c.salon} didn’t reply in time to your request for ${c.when}.`,
        "The time is free again: you can send a new request.",
      ],
    }),
    salon: (c) => ({
      subject: `Request expired: ${c.client}`,
      lines: [`${c.client}’s request for ${c.when} expired without a reply.`],
    }),
  },
  booking_reminder: {
    customer: (c) => ({
      subject:
        c.reminder === "2h"
          ? `Reminder: your appointment at ${c.salon} is in 2 hours`
          : `Reminder: your appointment at ${c.salon} is tomorrow`,
      lines: [`Your appointment at ${c.salon} is on ${c.when} (${c.services}).`],
    }),
  },
  booking_completed: {
    customer: (c) => ({
      subject: `Thank you for visiting ${c.salon}`,
      lines: [`Thank you for choosing ${c.salon}. See you soon!`],
    }),
  },
  fallback: (c) => ({
    subject: `Appointment update: ${c.salon}`,
    lines: [`Your appointment on ${c.when} at ${c.salon} was updated.`],
  }),
  footer: "Salonix — hair and beauty salons in Morocco",
};

const ar: Catalogue = {
  booking_requested: {
    customer: (c) => ({
      subject: `تم إرسال طلبك إلى ${c.salon}`,
      lines: [
        `تم إرسال طلب موعدك في ${c.salon} يوم ${c.when}.`,
        "يجب أن يؤكد الصالون الطلب، وسنراسلك فور رده.",
      ],
    }),
    salon: (c) => ({
      subject: `طلب موعد جديد: ${c.client}`,
      lines: [
        `يطلب ${c.client} موعدًا يوم ${c.when} (${c.services}).`,
        "اقبل الطلب أو ارفضه من لوحة تحكم Salonix.",
      ],
    }),
  },
  booking_confirmed: {
    customer: (c) => ({
      subject: `تم تأكيد موعدك في ${c.salon}`,
      lines: [`تم تأكيد موعدك في ${c.salon} يوم ${c.when} (${c.services}).`, "إلى اللقاء قريبًا!"],
    }),
    salon: (c) => ({
      subject: `موعد جديد: ${c.client}`,
      lines: [`حجز ${c.client} موعدًا يوم ${c.when} (${c.services}).`],
    }),
  },
  booking_rejected: {
    customer: (c) => ({
      subject: `لم يقبل ${c.salon} طلبك`,
      lines: [
        `لا يستطيع ${c.salon} استقبالك يوم ${c.when}.`,
        c.reason ? `السبب: ${c.reason}` : null,
        "يمكنك اختيار موعد آخر على Salonix.",
      ],
    }),
  },
  booking_cancelled: {
    customer: (c) => ({
      subject: `ألغى ${c.salon} موعدك`,
      lines: [
        `ألغى الصالون موعدك في ${c.salon} يوم ${c.when}.`,
        c.reason ? `السبب: ${c.reason}` : null,
      ],
    }),
    salon: (c) => ({
      subject: `إلغاء موعد: ${c.client}`,
      lines: [`ألغى ${c.client} موعده يوم ${c.when} (${c.services}).`],
    }),
  },
  booking_expired: {
    customer: (c) => ({
      subject: `انتهت صلاحية طلبك: ${c.salon}`,
      lines: [
        `لم يرد ${c.salon} في الوقت المحدد على طلبك ليوم ${c.when}.`,
        "أصبح الموعد متاحًا من جديد، ويمكنك إرسال طلب جديد.",
      ],
    }),
    salon: (c) => ({
      subject: `انتهت صلاحية طلب: ${c.client}`,
      lines: [`انتهت صلاحية طلب ${c.client} ليوم ${c.when} دون رد.`],
    }),
  },
  booking_reminder: {
    customer: (c) => ({
      subject:
        c.reminder === "2h"
          ? `تذكير: موعدك في ${c.salon} بعد ساعتين`
          : `تذكير: موعدك في ${c.salon} غدًا`,
      lines: [`موعدك في ${c.salon} يوم ${c.when} (${c.services}).`],
    }),
  },
  booking_completed: {
    customer: (c) => ({
      subject: `شكرًا لزيارتك ${c.salon}`,
      lines: [`شكرًا لاختيارك ${c.salon}. إلى اللقاء قريبًا!`],
    }),
  },
  fallback: (c) => ({
    subject: `تحديث موعدك: ${c.salon}`,
    lines: [`تم تحديث موعدك في ${c.salon} يوم ${c.when}.`],
  }),
  footer: "Salonix — صالونات الحلاقة والتجميل في المغرب",
};

const CATALOGUES: Record<Locale, Catalogue> = { ar, fr, en };

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderEmail(
  type: NotificationType,
  locale: Locale,
  payload: NotificationPayload,
): RenderedEmail {
  const language: Locale = locale in CATALOGUES ? locale : "fr";
  const catalogue = CATALOGUES[language];
  const audience = payload.audience === "salon" ? "salon" : "customer";
  const context: Context = {
    salon: payload.salon_name ?? "Salonix",
    client: payload.client_name ?? "",
    when: formatStartLocal(payload.start_local, language),
    services: (payload.services ?? []).join(language === "ar" ? "، " : ", "),
    reason: payload.reason?.trim() ? payload.reason.trim() : null,
    reminder: payload.reminder,
  };
  const template = catalogue[type]?.[audience] ?? catalogue.fallback;
  const { subject, lines } = template(context);
  const paragraphs = lines.filter((line): line is string => Boolean(line));

  const text = [...paragraphs, "", catalogue.footer].join("\n");
  const dir = language === "ar" ? "rtl" : "ltr";
  const html = [
    "<!doctype html>",
    `<html lang="${language}" dir="${dir}">`,
    '<body style="margin:0;background:#faf6f1;color:#2a1b22;font-family:Arial,Helvetica,sans-serif;">',
    `<div style="max-width:560px;margin:0 auto;padding:24px;text-align:${dir === "rtl" ? "right" : "left"};">`,
    `<h1 style="font-size:20px;line-height:1.3;margin:0 0 16px;">${escapeHtml(subject)}</h1>`,
    ...paragraphs.map(
      (line) =>
        `<p style="font-size:15px;line-height:1.6;margin:0 0 12px;">${escapeHtml(line)}</p>`,
    ),
    `<p style="font-size:12px;color:#6b5a62;margin:24px 0 0;">${escapeHtml(catalogue.footer)}</p>`,
    "</div>",
    "</body>",
    "</html>",
  ].join("");
  return { subject, text, html };
}
