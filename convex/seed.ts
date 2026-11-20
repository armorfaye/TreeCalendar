import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { RawEvent } from "./lib/rawEvent";
import { TIMEZONE } from "./lib/stanford";
import { ensureDefaults, upsertEvent } from "./lib/store";
import { toZonedIso } from "./lib/time";
import { localMidnight } from "./lib/when";
import { normalizeAll } from "./normalize";

const HOUR = 3_600_000;

/** [day offset, local start hour, hours long, title, venue, lat, lng, organizer, type label, description] */
type DemoRow = [number, number, number, string, string, number, number, string, string, string];

const DEMO: DemoRow[] = [
  [0, 12, 1, "AI Safety Reading Group", "Gates Computer Science Building, Room 104", 37.43, -122.1733, "Stanford AI Alignment", "Class/Seminar", "Weekly discussion of a recent paper. Lunch will be provided."],
  [0, 17, 2, "Study Break: Boba & Board Games", "Old Union, Clubhouse", 37.4249, -122.1702, "ASSU", "Social Event/Reception", "Take a break before finals with free boba and board games. All students welcome."],
  [0, 19, 2, "Stanford Jazz Orchestra Fall Concert", "Bing Concert Hall", 37.432, -122.1652, "Department of Music", "Performance", "The Stanford Jazz Orchestra plays big-band standards and student arrangements. Free for students."],
  [1, 12, 1, "Founders Lunch: Building in Public", "Huang Engineering Center, Mackenzie Room", 37.4277, -122.1747, "BASES", "Lecture/Presentation/Talk", "A founder talk for student entrepreneurs. Pizza provided for students who RSVP."],
  [1, 16, 1, "Resume Workshop with BEAM", "Tresidder Union, Oak West", 37.4243, -122.1705, "BEAM Career Education", "Workshop", "Bring a draft resume and leave with concrete edits. Open to undergraduate and graduate students."],
  [1, 18, 2, "Cardinal Volleyball vs. Cal", "Maples Pavilion", 37.4302, -122.1612, "Stanford Athletics", "Athletics", "Students get in free with ID. Wear red."],
  [2, 10, 1, "Sunrise Yoga on the Oval", "The Oval", 37.4296, -122.1691, "Vaden Health Services", "Health/Wellness", "All-levels yoga for students. Mats provided."],
  [2, 14, 2, "Cantor Student Night: Printmaking", "Cantor Arts Center", 37.433, -122.1704, "Cantor Arts Center", "Workshop", "Hands-on printmaking for students, with snacks served in the courtyard."],
  [3, 18, 3, "Diwali Celebration", "Old Union Courtyard", 37.4249, -122.1702, "Stanford Hindu Students Association", "Social Event/Reception", "Lights, music, and dinner. Free food for all students."],
  [3, 16, 1, "Climate Policy Seminar: Grid Decarbonization", "Y2E2 Building, Room 299", 37.4282, -122.1753, "Doerr School of Sustainability", "Lecture/Presentation/Talk", "A seminar on energy policy and the grid. Light refreshments."],
  [4, 11, 3, "Haas Center Volunteer Fair", "White Plaza", 37.4246, -122.1696, "Haas Center for Public Service", "Fair", "Meet community service organizations looking for student volunteers."],
  [5, 20, 2, "Ram's Head Theatrical Society: Fall One-Acts", "Pigott Theater", 37.4262, -122.1675, "Ram's Head", "Performance", "Student-written one-act plays. Free for students."],
];

export function demoEvents(now: number): RawEvent[] {
  return DEMO.map(([day, hour, hours, title, venue, lat, lng, organizer, type, description], i) => {
    const start = localMidnight(now, day) + hour * HOUR;
    return {
      source: "demo",
      sourceId: `demo-${i}`,
      title,
      description: `${description}\n\n(Demo event for local development.)`,
      url: `https://events.stanford.edu/?demo=${i}`,
      startsAt: toZonedIso(start, TIMEZONE),
      endsAt: toZonedIso(start + hours * HOUR, TIMEZONE),
      timezone: TIMEZONE,
      location: { online: false, name: venue, city: "Stanford", lat, lng },
      organizer,
      sourceTags: [type, "audience:Students"],
      sourceEventType: type,
    };
  });
}

/** `pnpm seed`: registers the Stanford feeds and adds demo events. Development only; no cron runs it. */
export const run = internalMutation({
  args: { demo: v.optional(v.boolean()) },
  returns: v.object({ demoEvents: v.number() }),
  handler: async (ctx, { demo = true }) => {
    await ensureDefaults(ctx);
    if (!demo) return { demoEvents: 0 };
    const events = await normalizeAll(demoEvents(Date.now()));
    let count = 0;
    for (const event of events) {
      if (!event) continue;
      await upsertEvent(ctx, event);
      count++;
    }
    return { demoEvents: count };
  },
});
