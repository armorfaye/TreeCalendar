/**
 * Checks a calendar subscribe link a student pastes (Outlook "Publish calendar" ICS link, Google
 * "Secret address in iCal format", Canvas "Calendar feed", iCloud public calendar, ...).
 *
 * The link is fetched by the server, so anything that could point inside a network is refused:
 * IP literals, localhost, single-label and internal-only host names, non-default ports.
 */
export type CalendarKind = "outlook" | "google" | "canvas" | "apple" | "other";

export type SubscribeUrlCheck =
  | { ok: true; url: string; host: string; kind: CalendarKind }
  | { ok: false; code: "bad_url"; message: string };

const MAX_URL_LENGTH = 2048;
const INTERNAL_SUFFIX = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|home\.arpa)$/i;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

const KINDS: [RegExp, CalendarKind][] = [
  [/(^|\.)(outlook\.office365\.com|outlook\.office\.com|outlook\.live\.com|outlook\.com)$/i, "outlook"],
  [/(^|\.)calendar\.google\.com$/i, "google"],
  [/(^|\.)(canvas\.stanford\.edu|instructure\.com)$/i, "canvas"],
  [/(^|\.)icloud\.com$/i, "apple"],
];

export const KIND_LABEL: Record<CalendarKind, string> = {
  outlook: "Outlook",
  google: "Google Calendar",
  canvas: "Canvas",
  apple: "iCloud",
  other: "Calendar",
};

export function kindOf(host: string): CalendarKind {
  return KINDS.find(([re]) => re.test(host))?.[1] ?? "other";
}

const fail = (message: string): SubscribeUrlCheck => ({ ok: false, code: "bad_url", message });

export function checkSubscribeUrl(input: string): SubscribeUrlCheck {
  const trimmed = input.trim();
  if (!trimmed) return fail("Paste your calendar's subscribe link");
  if (trimmed.length > MAX_URL_LENGTH) return fail("That link is too long");
  // webcal:// is just https:// for calendar apps.
  const normalized = trimmed.replace(/^webcals?:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return fail("That doesn't look like a link");
  }
  if (url.protocol !== "https:") return fail("Use the https:// or webcal:// link");
  if (url.username || url.password) return fail("Links with a username or password aren't supported");
  if (url.port && url.port !== "443") return fail("Links with a custom port aren't supported");
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") || IPV4.test(host)) return fail("Use a link with a web address, not an IP address");
  if (!host.includes(".") || INTERNAL_SUFFIX.test(host)) return fail("That address isn't reachable from the internet");
  url.hash = "";
  return { ok: true, url: url.toString(), host, kind: kindOf(host) };
}
