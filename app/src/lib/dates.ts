/** Local-time calendar math for the grid views. Days are local midnights. */
export const DAY_MS = 86_400_000;
export const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const startOfDay = (d: Date | number) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
export const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -d.getDay());
export const sameDay = (a: Date | number, b: Date | number) => new Date(a).toDateString() === new Date(b).toDateString();
export const dayKey = (d: Date | number) => startOfDay(d).getTime();

/** The 6×7 (or 5×7) grid of days covering a month, Sunday first. */
export function monthDays(anchor: Date): Date[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = startOfWeek(first);
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const weeks = Math.ceil((first.getDay() + last.getDate()) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
}

export type ViewMode = "list" | "day" | "week" | "month" | "posters";

/** The days a view shows around `anchor`. On phones the week view shows three days. */
export function visibleDays(view: ViewMode, anchor: Date, compact: boolean): Date[] {
  if (view === "month") return monthDays(anchor);
  if (view === "day") return [startOfDay(anchor)];
  // The list reads forward from the anchor, so it opens on today instead of last Sunday.
  if (view === "list") return Array.from({ length: 7 }, (_, i) => addDays(startOfDay(anchor), i));
  if (view === "week" && compact) return [0, 1, 2].map((i) => addDays(startOfDay(anchor), i));
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function step(view: ViewMode, anchor: Date, dir: 1 | -1, compact: boolean): Date {
  if (view === "month") return addMonths(anchor, dir);
  if (view === "day") return addDays(anchor, dir);
  return addDays(anchor, dir * (view === "week" && compact ? 3 : 7));
}

/** "November 2026", "Nov 16 – 22, 2026", "Nov 30 – Dec 6, 2026", "Saturday, Nov 21". */
export function rangeTitle(view: ViewMode, days: Date[], anchor: Date): string {
  if (view === "month") return `${MONTHS_LONG[anchor.getMonth()]} ${anchor.getFullYear()}`;
  const a = days[0];
  const b = days[days.length - 1];
  if (days.length === 1) return `${WEEKDAYS_SHORT[a.getDay()]}, ${MONTHS_SHORT[a.getMonth()]} ${a.getDate()}`;
  const left = `${MONTHS_SHORT[a.getMonth()]} ${a.getDate()}`;
  const right = a.getMonth() === b.getMonth() ? `${b.getDate()}` : `${MONTHS_SHORT[b.getMonth()]} ${b.getDate()}`;
  return `${left} – ${right}, ${b.getFullYear()}`;
}

/** "7 PM", "7:30 PM", or compact "7p" / "7:30p" for tight grid cells. */
export function clock(ms: number, compact = false) {
  const d = new Date(ms);
  const h = d.getHours();
  const m = d.getMinutes();
  const mm = m ? `:${String(m).padStart(2, "0")}` : "";
  if (compact) return `${h % 12 || 12}${mm}${h < 12 ? "a" : "p"}`;
  return `${h % 12 || 12}${mm} ${h < 12 ? "AM" : "PM"}`;
}

type Span = { startTime: number; endTime: number; allDay: boolean };

/** All-day listings and anything running 8+ hours (exhibitions, open hours) go in the all-day lane, not the hour grid. */
export const isAllDayish = (e: Span) => e.allDay || e.endTime - e.startTime >= 8 * 3_600_000;

export const occursOn = (e: Span, day: Date) => {
  const from = day.getTime();
  const to = addDays(day, 1).getTime();
  return e.startTime < to && Math.max(e.endTime, e.startTime + 1) > from;
};

/** The hour (0–23) of `day` a timed event starts in; one that began on an earlier day counts at midnight. */
export const startHourOn = (e: Span, day: Date) => new Date(Math.max(e.startTime, day.getTime())).getHours();

/** Parts of the day the list view groups events under, by starting hour. */
export const BANDS = [
  { label: "Morning", from: 0 },
  { label: "Midday", from: 11 },
  { label: "Afternoon", from: 14 },
  { label: "Evening", from: 17 },
] as const;
export const bandOf = (hour: number) => BANDS.reduce((label, b) => (hour >= b.from ? b.label : label), BANDS[0].label as string);

/**
 * Side-by-side columns for overlapping timed events in one day, like Google Calendar.
 * Returns each event's column and the column count of its overlap cluster.
 */
export function layoutDay<T extends { startTime: number; endTime: number }>(items: T[]): { item: T; col: number; cols: number }[] {
  const sorted = [...items].sort((a, b) => a.startTime - b.startTime || b.endTime - a.endTime);
  const out: { item: T; col: number; cols: number }[] = [];
  let cluster: { item: T; col: number; cols: number }[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    for (const c of cluster) c.cols = colEnds.length;
    out.push(...cluster);
    cluster = [];
    colEnds = [];
  };
  for (const item of sorted) {
    const end = Math.max(item.endTime, item.startTime + 30 * 60_000);
    if (item.startTime >= clusterEnd) flush();
    let col = colEnds.findIndex((e) => e <= item.startTime);
    if (col === -1) col = colEnds.push(end) - 1;
    else colEnds[col] = end;
    cluster.push({ item, col, cols: 0 });
    clusterEnd = Math.max(clusterEnd === -Infinity ? end : clusterEnd, end);
  }
  flush();
  return out;
}
