import type { FunctionReturnType } from "convex/server";

import type { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Placed } from "@/lib/calendar-prefs";

export type RangeEvent = NonNullable<FunctionReturnType<typeof api.events.range>>[number];
/** A campus event (from events.range) with its calendars and colors. */
export type CampusEvent = Placed<RangeEvent> & { mine?: undefined };

export type MyRangeEvent = NonNullable<FunctionReturnType<typeof api.myCalendars.range>>[number];
export type MyCalendar = NonNullable<FunctionReturnType<typeof api.myCalendars.list>>[number];
/**
 * An event from one of the student's own calendars (Outlook, Canvas, Google...). Shares the
 * fields the grid draws with campus events; campus-only actions (save, correct, friends) check
 * `mine` first.
 */
export type MineEvent = MyRangeEvent & {
  mine: { calendarId: Id<"my_calendars">; calendar: string };
  color: string;
  extra: string[];
  organizer: string;
  saved: false;
  freeFood: false;
  imageUrl?: undefined;
};

export type CalEvent = CampusEvent | MineEvent;
