import { ROBOTS_USER_AGENT } from "../convex/lib/robots.ts";

/** Same bot name the ingest pipeline uses, so robots.txt rules for TreeCalendarBot apply. */
export const USER_AGENT_STRING = `${ROBOTS_USER_AGENT}/0.1 (student project; public pages only)`;
