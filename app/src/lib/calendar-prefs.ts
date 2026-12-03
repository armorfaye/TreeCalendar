import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

import { HOSTS, SWATCH, THEMES, hostOf, themesOf, type Host, type Swatch, type Theme } from "@/convex/lib/calendars";
import type { ViewMode } from "@/lib/dates";

/** Which calendars are on, their colors, and the last view. Kept on this device. */
export type CalendarPrefs = {
  hiddenHosts: Host[];
  hiddenThemes: Theme[];
  hostColors: Partial<Record<Host, Swatch>>;
  themeColors: Partial<Record<Theme, Swatch>>;
  colorBy: "theme" | "host";
  /** The last view picked; null until the student picks one (phones then open on the list, wide screens on the week). */
  view: ViewMode | null;
  freeFoodOnly: boolean;
  savedOnly: boolean;
  /** The student's own calendars (my_calendars ids) that are switched off, and their colors. */
  hiddenMine: string[];
  mineColors: Partial<Record<string, Swatch>>;
};

const KEY = "treecalendar.calendar-prefs.v1";

export const DEFAULT_PREFS: CalendarPrefs = {
  hiddenHosts: [],
  hiddenThemes: [],
  hostColors: {},
  themeColors: {},
  colorBy: "theme",
  view: null,
  freeFoodOnly: false,
  savedOnly: false,
  hiddenMine: [],
  mineColors: {},
};

export function usePrefs() {
  const [prefs, setPrefs] = useState<CalendarPrefs>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<CalendarPrefs>) });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const update = useCallback((patch: Partial<CalendarPrefs> | ((p: CalendarPrefs) => Partial<CalendarPrefs>)) => {
    setPrefs((prev) => {
      const next = { ...prev, ...(typeof patch === "function" ? patch(prev) : patch) };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  return { prefs, update, loaded };
}

export const toggled = <T>(list: T[], id: T) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export const hostColor = (prefs: CalendarPrefs, id: Host) => SWATCH[prefs.hostColors[id] ?? HOSTS.find((h) => h.id === id)!.color];
export const themeColor = (prefs: CalendarPrefs, id: Theme) => SWATCH[prefs.themeColors[id] ?? THEMES.find((t) => t.id === id)!.color];

/** Default colors for the student's own calendars, in the order they were added. */
const MINE_DEFAULTS: Swatch[] = ["bay", "plum", "sandstone", "sage", "lupine", "redwood", "fog"];
export const mineColor = (prefs: CalendarPrefs, id: string, index: number) =>
  SWATCH[prefs.mineColors[id] ?? MINE_DEFAULTS[Math.max(0, index) % MINE_DEFAULTS.length]];

type Classifiable = Parameters<typeof themesOf>[0];

/**
 * An event plus its calendars: one host, one or more themes (main first). `color` is the main
 * visible calendar's color; `extra` holds the colors of its other visible themes for small dots.
 */
export type Placed<E> = E & { host: Host; theme: Theme; themes: Theme[]; color: string; extra: string[] };

export function place<E extends Classifiable>(events: E[], prefs: CalendarPrefs, search: string): Placed<E>[] {
  const q = search.trim().toLowerCase();
  const out: Placed<E>[] = [];
  for (const e of events) {
    const host = hostOf(e);
    const themes = themesOf(e).filter((t) => !prefs.hiddenThemes.includes(t));
    if (prefs.hiddenHosts.includes(host) || themes.length === 0) continue;
    const theme = themes[0];
    if (prefs.freeFoodOnly && !(e as { freeFood?: boolean }).freeFood) continue;
    if (prefs.savedOnly && !(e as { saved?: boolean }).saved) continue;
    if (q) {
      const hay = `${e.title} ${e.organizer ?? ""} ${(e as { venue?: string }).venue ?? ""}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    const color = prefs.colorBy === "host" ? hostColor(prefs, host) : themeColor(prefs, theme);
    const extra = prefs.colorBy === "theme" ? themes.slice(1).map((t) => themeColor(prefs, t)) : themes.map((t) => themeColor(prefs, t));
    out.push({ ...e, host, theme, themes, color, extra });
  }
  return out;
}

/** `#RRGGBB` + alpha (0–1) as `#RRGGBBAA`. */
export const tint = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, "0")}`;

type MineInput = { calendarId: string; title: string; venue?: string };
export type PlacedMine<E extends MineInput> = E & {
  mine: { calendarId: E["calendarId"]; calendar: string };
  color: string;
  extra: string[];
  organizer: string;
  saved: false;
  freeFood: false;
};

/**
 * Events from the student's own calendars. Campus filters (free food, saved only, hosts, kinds)
 * don't apply to them, the same way your own calendar stays visible in Google Calendar; each
 * one has its own switch instead. Search still applies.
 */
export function placeMine<E extends MineInput>(events: E[], calendars: { _id: string; name: string }[], prefs: CalendarPrefs, search: string): PlacedMine<E>[] {
  const q = search.trim().toLowerCase();
  const index = new Map(calendars.map((c, i) => [c._id, i]));
  const out: PlacedMine<E>[] = [];
  for (const e of events) {
    const i = index.get(e.calendarId);
    if (i === undefined || prefs.hiddenMine.includes(e.calendarId)) continue;
    const calendar = calendars[i].name;
    if (q && !`${e.title} ${e.venue ?? ""} ${calendar}`.toLowerCase().includes(q)) continue;
    out.push({ ...e, mine: { calendarId: e.calendarId, calendar }, color: mineColor(prefs, e.calendarId, i), extra: [], organizer: calendar, saved: false, freeFood: false });
  }
  return out;
}
