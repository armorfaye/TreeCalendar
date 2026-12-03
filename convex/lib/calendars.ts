/**
 * The calendar view's "calendars": every event belongs to exactly one host calendar (who runs it)
 * and exactly one theme calendar (what kind of time it is). Students toggle and recolor both.
 *
 * Derived from fields events already have (source, category, tags, title), so nothing here
 * changes the schema or the ingest pipeline.
 */
import type { Category } from "./categories";

/** Color choices for calendars, named after things on and around campus. */
export const PALETTE = [
  { id: "cardinal", label: "Cardinal", hex: "#B1040E" },
  { id: "poppy", label: "Poppy", hex: "#E8590C" },
  { id: "sandstone", label: "Sandstone", hex: "#B7811F" },
  { id: "palm", label: "Palm Drive", hex: "#2F7D3B" },
  { id: "sage", label: "Sage", hex: "#6F8A57" },
  { id: "bay", label: "Bay", hex: "#0B7A83" },
  { id: "lagunita", label: "Lagunita", hex: "#2563C9" },
  { id: "lupine", label: "Lupine", hex: "#6A4BC4" },
  { id: "plum", label: "Plum", hex: "#8F2D8C" },
  { id: "sunset", label: "Sunset", hex: "#D63370" },
  { id: "redwood", label: "Redwood", hex: "#8A4A2C" },
  { id: "fog", label: "Fog", hex: "#6B7078" },
  { id: "dish", label: "The Dish", hex: "#3F6385" },
] as const;

export type Swatch = (typeof PALETTE)[number]["id"];
export const SWATCH: Record<Swatch, string> = Object.fromEntries(PALETTE.map((p) => [p.id, p.hex])) as Record<Swatch, string>;

export const HOSTS = [
  { id: "stanford", label: "Stanford", hint: "Departments, centers, athletics", color: "cardinal" },
  { id: "clubs", label: "Student clubs", hint: "Student orgs and club calendars", color: "lagunita" },
  { id: "nearby", label: "Around Palo Alto", hint: "Luma and Eventbrite near campus", color: "palm" },
] as const satisfies readonly { id: string; label: string; hint: string; color: Swatch }[];

export type Host = (typeof HOSTS)[number]["id"];

export const THEME_GROUPS = [
  { id: "fun", label: "Fun" },
  { id: "serious", label: "Serious" },
  { id: "build", label: "Build things" },
] as const;

export const THEMES = [
  { id: "parties", label: "Parties & social", group: "fun", color: "sunset" },
  { id: "arts", label: "Arts & music", group: "fun", color: "poppy" },
  { id: "sports", label: "Games & sports", group: "fun", color: "cardinal" },
  { id: "wellness", label: "Wellness", group: "fun", color: "sage" },
  { id: "talks", label: "Talks & lectures", group: "serious", color: "dish" },
  { id: "workshops", label: "Workshops & classes", group: "serious", color: "lagunita" },
  { id: "career", label: "Career", group: "serious", color: "redwood" },
  { id: "community", label: "Community & service", group: "serious", color: "bay" },
  { id: "startups", label: "Entrepreneurship", group: "build", color: "sandstone" },
  { id: "hackathons", label: "Hackathons", group: "build", color: "palm" },
  { id: "other", label: "Everything else", group: null, color: "fog" },
] as const satisfies readonly { id: string; label: string; group: (typeof THEME_GROUPS)[number]["id"] | null; color: Swatch }[];

export type Theme = (typeof THEMES)[number]["id"];

type Classifiable = { source: string; category: Category; tags: string[]; title: string; organizer?: string };

const STANFORD_SOURCES = new Set(["localist", "gostanford", "gsb-events", "hai-events", "fsi-events", "stanford-sites"]);
const NEARBY_SOURCES = new Set(["luma-discover", "eventbrite"]);

/**
 * Who runs it. Official feeds are Stanford; CardinalEngage, club Luma calendars and pages linked
 * from club listings (Partiful etc.) are clubs; Luma discover and Eventbrite search are nearby.
 */
export function hostOf(e: Pick<Classifiable, "source">): Host {
  if (STANFORD_SOURCES.has(e.source) || e.source.startsWith("site:")) return "stanford";
  if (NEARBY_SOURCES.has(e.source)) return "nearby";
  return "clubs";
}

const HACKATHON = /\b(hackathons?|hack-a-thons?|hack\s?(nights?|days?|weeks?)|buildathons?|makeathons?|ideathons?|datathons?|treehacks)\b/i;
const STARTUP = /\b(start-?ups?|founders?|entrepreneur\w*|venture|vcs?|pitch(es)?|demo day|accelerator|bases|startx|seed round|fundrais\w*)\b/i;
const PARTY = /\b(part(y|ies)|after-?party|mixer|formal|ball|gala|rave|dance night|kickback|happy hour|study break|game night|karaoke)\b/i;
const SERIOUS: Category[] = ["talk", "workshop", "career"];

const WELLNESS = /\b(yoga|meditat\w*|mindful\w*|wellness|well-being|wellbeing|fitness|run club|self-care|mental health)\b/i;
const CAREER = /\b(career|recruiting|internships?|job fair|resume|coffee chat|info session|networking)\b/i;

const FROM_CATEGORY: Record<Category, Theme> = {
  talk: "talks",
  workshop: "workshops",
  arts: "arts",
  sports: "sports",
  social: "parties",
  career: "career",
  wellness: "wellness",
  community: "community",
  other: "other",
};

/** Interest tags that also name a kind of event. Topic-only tags (AI, policy...) don't. */
const FROM_TAG: Partial<Record<string, Theme>> = {
  music: "arts",
  "visual-art": "arts",
  athletics: "sports",
  health: "wellness",
  startups: "startups",
  service: "community",
};

/**
 * Every kind of time an event is, most specific first: a hackathon pitch night is
 * ["hackathons", "startups", "talks"]. The first entry is its main theme (its color);
 * the event shows whenever any of its themes is switched on. "other" only when nothing fits.
 */
export function themesOf(e: Classifiable): Theme[] {
  const text = `${e.title} ${e.organizer ?? ""}`;
  const out: Theme[] = [];
  const add = (t: Theme | undefined) => {
    if (t && t !== "other" && !out.includes(t)) out.push(t);
  };
  if (HACKATHON.test(e.title)) add("hackathons");
  if (e.source === "luma-startx" || e.source === "luma-bases" || STARTUP.test(text)) add("startups");
  if (!SERIOUS.includes(e.category) && PARTY.test(e.title)) add("parties");
  add(FROM_CATEGORY[e.category]);
  for (const tag of e.tags) add(FROM_TAG[tag]);
  if (WELLNESS.test(e.title)) add("wellness");
  if (CAREER.test(e.title)) add("career");
  return out.length ? out : ["other"];
}
