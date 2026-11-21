import { createEventInCalendarAsync } from "expo-calendar";
import { Platform } from "react-native";

export type CalendarEvent = {
  _id?: string;
  title: string;
  startTime: number;
  endTime: number;
  allDay: boolean;
  timezone: string;
  venue?: string;
  address?: string;
  isOnline: boolean;
  url: string;
  description: string;
};

const where = (e: CalendarEvent) => (e.isOnline ? e.url : [e.venue, e.address].filter(Boolean).join(", "));
const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
const localDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
};
const nextDay = (ms: number) => new Date(new Date(ms).setHours(24, 0, 0, 0)).getTime();

/**
 * Google Calendar's "new event" page, opened in a specific Google account. Stanford student
 * accounts have Calendar turned off, so `authuser` points it at the student's personal account
 * (they need to be signed in to it in this browser).
 */
export function googleCalendarUrl(event: CalendarEvent, account?: string | null) {
  const dates = event.allDay ? `${localDate(event.startTime)}/${localDate(nextDay(event.endTime - 1))}` : `${utc(event.startTime)}/${utc(event.endTime)}`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates,
    details: `${event.description.slice(0, 500)}\n\n${event.url}`,
    location: where(event),
    ctz: event.timezone,
  });
  if (account) params.set("authuser", account);
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Opens the event in Google Calendar (web) or the system "new event" sheet (phones). Returns true when added. */
export async function addToCalendar(event: CalendarEvent, account?: string | null): Promise<boolean> {
  if (Platform.OS === "web") {
    window.open(googleCalendarUrl(event, account), "_blank", "noopener");
    return true;
  }
  const result = await createEventInCalendarAsync({
    title: event.title,
    startDate: new Date(event.startTime),
    endDate: new Date(event.endTime),
    allDay: event.allDay,
    timeZone: event.timezone,
    location: where(event),
    url: event.url,
    notes: `${event.description.slice(0, 800)}\n\n${event.url}`,
  });
  return result.action === "saved";
}

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** RFC 5545 lines are at most 75 octets; continuation lines start with a space. */
const fold = (line: string) => line.match(/.{1,73}/g)?.join("\r\n ") ?? line;

const vevent = (event: CalendarEvent, now: number) => [
  "BEGIN:VEVENT",
  `UID:${event._id ?? utc(event.startTime)}@treecalendar`,
  `DTSTAMP:${utc(now)}`,
  ...(event.allDay
    ? [`DTSTART;VALUE=DATE:${localDate(event.startTime)}`, `DTEND;VALUE=DATE:${localDate(nextDay(event.endTime - 1))}`]
    : [`DTSTART:${utc(event.startTime)}`, `DTEND:${utc(event.endTime)}`]),
  `SUMMARY:${icsText(event.title)}`,
  `DESCRIPTION:${icsText(`${event.description.slice(0, 1500)}\n\n${event.url}`)}`,
  `LOCATION:${icsText(where(event))}`,
  `URL:${event.url}`,
  "END:VEVENT",
];

/**
 * An .ics file with one or more events, for Google Calendar's Import, Apple Calendar, or Outlook.
 * Stable UIDs mean importing the same event twice updates it instead of duplicating it.
 */
export function icsFor(events: CalendarEvent | CalendarEvent[], now = Date.now()) {
  const list = Array.isArray(events) ? events : [events];
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TreeCalendar//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:TreeCalendar", ...list.flatMap((e) => vevent(e, now)), "END:VCALENDAR"];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Web only: saves one or more events as an .ics file. */
export function downloadIcs(events: CalendarEvent | CalendarEvent[], filename?: string) {
  if (Platform.OS !== "web") return;
  const list = Array.isArray(events) ? events : [events];
  const blob = new Blob([icsFor(list)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename ?? `${list[0]?.title.replace(/[^\w\s-]/g, "").trim().slice(0, 60) || "event"}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Google Calendar's Import page in the student's personal account. */
export const googleImportUrl = (account?: string | null) =>
  `https://calendar.google.com/calendar/r/settings/export${account ? `?authuser=${encodeURIComponent(account)}` : ""}`;
