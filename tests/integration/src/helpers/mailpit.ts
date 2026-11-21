import { getEnv } from "./env";

export interface ReceivedEmail {
  id: string;
  subject: string;
  html: string;
  text: string;
}

interface SearchResponse {
  messages?: { ID: string }[];
}

interface MessageResponse {
  Subject: string;
  HTML: string;
  Text: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls the local Mailpit inbox (REST API `${MAILPIT_URL}/api/v1`) for the newest email to `to`. */
export async function waitForEmail(to: string, timeoutMs = 20_000): Promise<ReceivedEmail> {
  const base = `${getEnv().mailpitUrl}/api/v1`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = await fetch(`${base}/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    if (search.ok) {
      const { messages } = (await search.json()) as SearchResponse;
      const newest = messages?.[0];
      if (newest) {
        const message = await fetch(`${base}/message/${newest.ID}`);
        if (!message.ok) throw new Error(`Mailpit message ${newest.ID}: HTTP ${message.status}`);
        const body = (await message.json()) as MessageResponse;
        return { id: newest.ID, subject: body.Subject, html: body.HTML, text: body.Text };
      }
    }
    await sleep(500);
  }
  throw new Error(`No email to ${to} arrived in Mailpit within ${timeoutMs} ms`);
}

/** The token-hash link of an auth email (the button's href). */
export function tokenHashLink(html: string): URL {
  const match = /href="([^"]*token_hash=[^"]*)"/.exec(html);
  if (!match?.[1]) throw new Error("No token_hash link in the email");
  return new URL(match[1].replaceAll("&amp;", "&"));
}
