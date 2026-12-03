/**
 * Inbound email, as handed to us by the mail provider (Postmark inbound webhook, or any relay
 * such as a Cloudflare Email Worker that posts the simple JSON shape below).
 *
 * We never store the email itself: it is read once, events are pulled out of it, and only those
 * events are kept.
 */

export type InboundEmail = {
  /** Envelope recipients plus To/Cc addresses, lowercased. */
  recipients: string[];
  from: string;
  subject: string;
  text: string;
  html: string;
  messageId: string;
  /** When the message was sent (Date header), else when we received it. */
  sentAt: number;
  /** Lowercased header name -> value. */
  headers: Record<string, string>;
};

const ADDRESS = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
export const addressesIn = (value: unknown): string[] => (typeof value === "string" ? (value.match(ADDRESS) ?? []).map((a) => a.toLowerCase()) : []);

const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Accepts Postmark's inbound JSON (`OriginalRecipient`, `ToFull`, `TextBody`, `Headers: [{Name, Value}]`)
 * or the generic shape `{ to, from, subject, text, html, messageId, date, headers: {name: value} }`.
 */
export function parseInbound(body: unknown, receivedAt: number): InboundEmail | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const headers: Record<string, string> = {};
  if (Array.isArray(b.Headers)) {
    for (const h of b.Headers as { Name?: unknown; Value?: unknown }[]) if (typeof h?.Name === "string") headers[h.Name.toLowerCase()] = str(h.Value);
  } else if (b.headers && typeof b.headers === "object") {
    for (const [k, v] of Object.entries(b.headers as Record<string, unknown>)) headers[k.toLowerCase()] = str(v);
  }
  const recipients = [
    ...addressesIn(b.OriginalRecipient),
    ...addressesIn(b.to),
    ...addressesIn(b.To),
    ...addressesIn(b.Cc),
    ...addressesIn(b.cc),
    ...addressesIn(headers["delivered-to"]),
    ...addressesIn(headers["x-original-to"]),
  ];
  const from = addressesIn(b.From ?? b.from)[0] ?? "";
  const text = str(b.TextBody ?? b.text);
  const html = str(b.HtmlBody ?? b.html);
  if (!recipients.length || (!text.trim() && !html.trim())) return null;
  const date = Date.parse(str(b.Date ?? b.date ?? headers.date));
  // A Date header far from now is wrong or spoofed; relative dates ("this Friday") resolve against it.
  const sentAt = Number.isFinite(date) && Math.abs(date - receivedAt) < 30 * 86_400_000 ? date : receivedAt;
  return {
    recipients: [...new Set(recipients)],
    from,
    subject: str(b.Subject ?? b.subject).slice(0, 300),
    text,
    html,
    messageId: str(b.MessageID ?? b.messageId ?? headers["message-id"]).slice(0, 300) || `${from}#${sentAt}`,
    sentAt,
    headers,
  };
}

/** The local part of the first recipient at our inbound domain. */
export function localPartAt(email: Pick<InboundEmail, "recipients">, domain: string): string[] {
  const suffix = `@${domain.toLowerCase()}`;
  return email.recipients.filter((r) => r.endsWith(suffix)).map((r) => r.slice(0, -suffix.length).split("+")[0]);
}

/**
 * Who a list email came from, by every address a mailing list stamps on it: List-Post, List-Id
 * (`<dance.lists.stanford.edu>` -> dance@lists.stanford.edu), Sender, From.
 */
export function listAddresses(email: Pick<InboundEmail, "from" | "headers">): string[] {
  const h = email.headers;
  const out = [...addressesIn(h["list-post"]), ...addressesIn(h.sender), ...addressesIn(h["x-original-sender"]), email.from];
  const id = /<([^>]+)>/.exec(h["list-id"] ?? "")?.[1]?.toLowerCase();
  if (id && id.includes(".")) {
    const [name, ...rest] = id.split(".");
    out.push(`${name}@${rest.join(".")}`);
  }
  return [...new Set(out.filter(Boolean))];
}

/** SPF/DKIM said no. Only checked for the public inbox, where a forged list email would reach everyone. */
export function failedAuthentication(email: Pick<InboundEmail, "headers">): boolean {
  const spf = email.headers["received-spf"];
  const results = email.headers["authentication-results"] ?? "";
  if (spf && !/^\s*pass\b/i.test(spf)) return true;
  if (/\bdmarc=fail\b/i.test(results)) return true;
  return false;
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** HTML for the extractor: the HTML part if there is one, else the plain text as paragraphs. */
export function emailAsHtml(email: Pick<InboundEmail, "subject" | "from" | "sentAt" | "text" | "html">): string {
  const sent = new Date(email.sentAt).toUTCString();
  const head = `<title>${escapeHtml(email.subject)}</title>`;
  const meta = `<p>Email from ${escapeHtml(email.from)}, sent ${sent}. Subject: ${escapeHtml(email.subject)}</p>`;
  if (email.html.trim()) {
    const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(email.html)?.[1] ?? email.html;
    return `<html><head>${head}</head><body><main>${meta}${body}</main></body></html>`;
  }
  const paragraphs = email.text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line).replace(/https?:\/\/[^\s<>"]+/g, (url) => `<a href="${url}">${url}</a>`)}</p>`)
    .join("");
  return `<html><head>${head}</head><body><main>${meta}${paragraphs}</main></body></html>`;
}

/** Mailman's info page for a lists.stanford.edu address, used as the event link when the email has none. */
export function listPage(address: string): string {
  const m = /^([^@]+)@lists\.stanford\.edu$/i.exec(address);
  return m ? `https://mailman.stanford.edu/mailman/listinfo/${m[1].toLowerCase()}` : `mailto:${address}`;
}

const TOKEN_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** A forwarding address local part: hard to guess, easy to read out loud. */
export function newInboxToken(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  return `cal-${[...random(12)].map((b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join("")}`;
}

export const isInboxToken = (s: string) => /^cal-[a-z2-9]{12}$/.test(s);
