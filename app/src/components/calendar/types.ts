import type { FunctionReturnType } from "convex/server";

import type { api } from "@/convex/_generated/api";
import type { Placed } from "@/lib/calendar-prefs";

export type RangeEvent = NonNullable<FunctionReturnType<typeof api.events.range>>[number];
export type CalEvent = Placed<RangeEvent>;
