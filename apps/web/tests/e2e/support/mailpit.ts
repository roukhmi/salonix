import { MAILPIT_URL } from "./env";

interface MailpitAddress {
  Address: string;
}

interface MailpitSummary {
  ID: string;
  To: MailpitAddress[] | null;
  Created: string;
  Subject: string;
}

interface MailpitMessage {
  HTML: string;
  Text: string;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Mailpit ${url} answered ${response.status}`);
  return (await response.json()) as T;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&#x3D;|&#61;/g, "=")
    .replace(/&quot;/g, '"');
}

/** Every `/auth/confirm?token_hash=…` link in a message (HTML first, then text). */
export function extractConfirmLinks(message: MailpitMessage): URL[] {
  const body = `${message.HTML ?? ""}\n${message.Text ?? ""}`;
  const links = body.match(/https?:\/\/[^\s"'<>]+\/auth\/confirm\?[^\s"'<>]+/g) ?? [];
  return links.map((link) => new URL(decodeEntities(link)));
}

/**
 * Waits for the newest email to `to` received after `since` that contains an
 * `/auth/confirm` link of the given type, and returns the link's path + query (so the test
 * opens it on its own base URL).
 */
export async function waitForAuthLink(
  to: string,
  type: "email" | "signup" | "recovery",
  since: Date,
  timeoutMs = 30_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  const wanted = to.toLowerCase();
  const accepted = type === "recovery" ? ["recovery"] : ["email", "signup"];
  while (Date.now() < deadline) {
    const { messages } = await getJson<{ messages: MailpitSummary[] }>(
      `${MAILPIT_URL}/api/v1/messages?limit=100`,
    );
    const candidates = messages
      .filter((m) => (m.To ?? []).some((a) => a.Address.toLowerCase() === wanted))
      .filter((m) => new Date(m.Created).getTime() >= since.getTime() - 2_000)
      .sort((a, b) => new Date(b.Created).getTime() - new Date(a.Created).getTime());
    for (const summary of candidates) {
      const message = await getJson<MailpitMessage>(`${MAILPIT_URL}/api/v1/message/${summary.ID}`);
      const link = extractConfirmLinks(message).find((url) =>
        accepted.includes(url.searchParams.get("type") ?? ""),
      );
      if (link) return `${link.pathname}${link.search}`;
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`No ${type} email with an /auth/confirm link reached ${to} within ${timeoutMs} ms`);
}

/** Number of emails received by `to` since `since` (used to check neutral flows). */
export async function countEmailsTo(to: string, since: Date): Promise<number> {
  const { messages } = await getJson<{ messages: MailpitSummary[] }>(
    `${MAILPIT_URL}/api/v1/messages?limit=100`,
  );
  const wanted = to.toLowerCase();
  return messages.filter(
    (m) =>
      (m.To ?? []).some((a) => a.Address.toLowerCase() === wanted) &&
      new Date(m.Created).getTime() >= since.getTime() - 2_000,
  ).length;
}
