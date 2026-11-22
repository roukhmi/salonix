// E-mail transports for the notification outbox. Chosen with EMAIL_TRANSPORT:
//   mailpit — local inbox HTTP API (development and CI),
//   brevo   — Brevo transactional API over HTTPS (staging/production; decision D10),
//   log     — no sending, a masked log line only.
// HTTP APIs are used instead of SMTP: hosted Edge Functions block outbound SMTP ports 25/587.

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailTransport {
  /** Sends the e-mail and returns the provider's message id (null when there is none). */
  send(email: OutgoingEmail): Promise<string | null>;
}

interface Sender {
  name: string;
  email: string;
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** Parses `Name <address>` or a bare address. */
export function parseSender(value: string): Sender {
  const match = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(value);
  if (match) return { name: match[1] || "Salonix", email: match[2] as string };
  if (/^[^<>\s]+@[^<>\s]+$/.test(value.trim())) return { name: "Salonix", email: value.trim() };
  throw new Error("EMAIL_FROM must be an address or 'Name <address>'");
}

/** Keeps logs free of full addresses: `s***@example.ma`. */
export function maskEmail(address: string): string {
  const [local = "", domain = ""] = address.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}

async function failOnHttpError(response: Response, provider: string): Promise<void> {
  if (response.ok) return;
  const body = (await response.text()).slice(0, 300);
  throw new Error(`${provider} answered ${response.status}: ${body}`);
}

function mailpit(apiUrl: string, sender: Sender): EmailTransport {
  return {
    async send(email) {
      const response = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          From: { Email: sender.email, Name: sender.name },
          To: [{ Email: email.to }],
          Subject: email.subject,
          Text: email.text,
          HTML: email.html,
        }),
      });
      await failOnHttpError(response, "Mailpit");
      const result = (await response.json()) as { ID?: string };
      return result.ID ?? null;
    },
  };
}

function brevo(apiKey: string, sender: Sender): EmailTransport {
  return {
    async send(email) {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": apiKey,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          sender,
          to: [{ email: email.to }],
          subject: email.subject,
          textContent: email.text,
          htmlContent: email.html,
        }),
      });
      await failOnHttpError(response, "Brevo");
      const result = (await response.json()) as { messageId?: string };
      return result.messageId ?? null;
    },
  };
}

export function emailTransportFromEnv(): EmailTransport {
  const kind = Deno.env.get("EMAIL_TRANSPORT") ?? "log";
  const sender = parseSender(Deno.env.get("EMAIL_FROM") ?? "Salonix <no-reply@salonix.test>");
  switch (kind) {
    case "mailpit":
      return mailpit(requiredEnv("MAILPIT_API_URL"), sender);
    case "brevo":
      return brevo(requiredEnv("BREVO_API_KEY"), sender);
    case "log":
      return {
        send(email) {
          console.log(
            `[deliver-notifications] log transport: "${email.subject}" → ${maskEmail(email.to)}`,
          );
          return Promise.resolve(null);
        },
      };
    default:
      throw new Error(`Unknown EMAIL_TRANSPORT "${kind}"`);
  }
}
