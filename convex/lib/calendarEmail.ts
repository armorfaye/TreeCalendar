const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Checks a personal calendar email. Stanford student accounts have Google Calendar turned off,
 * so stanford.edu addresses (and subdomains) are refused with a pointer to use a personal one.
 */
export function checkCalendarEmail(raw: string): { ok: true; email: string } | { ok: false; code: "invalid_email" | "stanford_email"; message: string } {
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return { ok: false, code: "invalid_email", message: "Enter an email like you@gmail.com" };
  if (/(^|[@.])stanford\.edu$/.test(email)) {
    return { ok: false, code: "stanford_email", message: "Stanford accounts can't use Google Calendar. Use a personal Google account." };
  }
  return { ok: true, email };
}
