export const STANFORD_DOMAIN = "stanford.edu";
export const TIMEZONE = "America/Los_Angeles";

/** Main Quad. Events within CAMPUS_RADIUS_KM count as "on or near campus" (covers Palo Alto and Menlo Park). */
export const CAMPUS = { lat: 37.4275, lng: -122.1697 };
export const CAMPUS_RADIUS_KM = 8;
/** Tighter radius for open, city-wide sources (Luma, Eventbrite): the campus itself, not Palo Alto at large. */
export const ON_CAMPUS_KM = 1.2;
/** "Stanford" as a place or org, but not the shopping center or Stanford Ave in Palo Alto. */
export const STANFORD_WORD = /\bstanford\b(?!\s+(shopping|ave(nue)?\b|mall))/i;

export type GoogleProfile = {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  hd?: unknown;
  name?: unknown;
  picture?: unknown;
};

export class NotStanfordError extends Error {
  constructor(reason: string) {
    super(`Only Stanford accounts can sign in (${reason})`);
    this.name = "NotStanfordError";
  }
}

/** Lowercased address if it is exactly <sunet>@stanford.edu (no subdomains like alumni.stanford.edu), else null. */
export function stanfordEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  const match = /^([a-z0-9][a-z0-9._+-]{0,63})@stanford\.edu$/.exec(email);
  return match ? email : null;
}

export const sunetIdOf = (email: string) => email.slice(0, email.indexOf("@")).split("+")[0];

/**
 * Accepts a Google ID-token profile only when Google says it belongs to the stanford.edu Workspace.
 * `hd` is set by Google for Workspace accounts and cannot be forged by the user, unlike the email
 * text alone (a personal Gmail can't have hd=stanford.edu). Stanford accounts authenticate through
 * Stanford Login with Duo before Google ever issues this token.
 */
export function stanfordProfile(profile: GoogleProfile) {
  if (profile.hd !== STANFORD_DOMAIN) throw new NotStanfordError("not a stanford.edu Google Workspace account");
  if (profile.email_verified !== true) throw new NotStanfordError("email not verified");
  const email = stanfordEmail(profile.email);
  if (!email) throw new NotStanfordError("email is not @stanford.edu");
  if (typeof profile.sub !== "string" || !profile.sub) throw new NotStanfordError("missing account id");
  return {
    id: profile.sub,
    email,
    sunetId: sunetIdOf(email),
    name: typeof profile.name === "string" && profile.name.trim() ? profile.name.trim() : undefined,
    image: typeof profile.picture === "string" && profile.picture.startsWith("https://") ? profile.picture : undefined,
  };
}

/** "jdoe", "JDoe@stanford.edu", " jdoe " -> "jdoe"; anything else -> null. */
export function normalizeSunetId(raw: string): string | null {
  const text = raw.trim().toLowerCase();
  const id = text.endsWith("@stanford.edu") ? text.slice(0, -"@stanford.edu".length) : text;
  return /^[a-z0-9][a-z0-9._-]{0,63}$/.test(id) ? id : null;
}
