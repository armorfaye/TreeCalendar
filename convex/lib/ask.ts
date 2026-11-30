import { CATEGORIES, CATEGORY_IDS, INTEREST_IDS, INTERESTS, isCategory, isInterest, type Category, type Interest } from "./categories";
import { TIMEZONE } from "./stanford";
import { rulesEnrich } from "./tagger";
import { WHENS, isWhen, type When } from "./when";

export const MAX_ASK_LENGTH = 200;

export type AskFilter = {
  when: When;
  category?: Category;
  freeFood?: boolean;
  tags?: Interest[];
  search?: string;
};

export const ASK_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["when", "category", "freeFood", "tags", "search"],
  properties: {
    when: { type: "string", enum: WHENS },
    category: { type: ["string", "null"], enum: [...CATEGORY_IDS, null] },
    freeFood: { type: "boolean" },
    tags: { type: "array", items: { type: "string", enum: INTEREST_IDS } },
    search: { type: ["string", "null"] },
  },
} as const;

export function askSystemPrompt(now: Date): string {
  const today = new Intl.DateTimeFormat("en-US", { timeZone: TIMEZONE, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(now);
  return `You turn a Stanford student's request into a filter for a campus events app. It is ${today} (Pacific time).
Return JSON {"when", "category", "freeFood", "tags", "search"}:
- when: one of ${WHENS.join(", ")}. "now" = happening now or in the next couple of hours ("right now", "rn", "soon"); "tonight" = this evening; "weekend" = Fri evening through Sunday; "week" = next 7 days; "upcoming" when no time is implied.
- category: one of ${CATEGORIES.map((c) => `${c.id} (${c.label})`).join(", ")}, or null if the request doesn't name a kind of event.
- freeFood: true only if they ask for food (free food, pizza, lunch, snacks, "hungry").
- tags: topics from ${INTERESTS.map((i) => `${i.id} (${i.label})`).join(", ")} that the request asks about. Usually zero or one.
- search: a short keyword (a building, speaker, group, or specific subject not covered above, e.g. "Gates", "Bing Concert Hall", "a cappella"), or null. Never put time words, "free food", or a category name in search.`;
}

const TIME_RULES: [When, RegExp][] = [
  ["now", /\b(right now|rn|happening now|going on now|soon|in the next (hour|couple hours?))\b/i],
  ["tonight", /\b(tonight|this evening|later today)\b/i],
  ["tomorrow", /\b(tomorrow|tmrw|tmr)\b/i],
  ["weekend", /\b(this )?(weekend|saturday|sunday|sat|sun)\b/i],
  ["week", /\b(this|next) week\b|\bweek\b/i],
  ["today", /\b(today|now|this (morning|afternoon))\b/i],
];

const CATEGORY_RULES: [Category, RegExp][] = [
  ["career", /\b(career|jobs?|internships?|recruit\w*|resume|info sessions?)\b/i],
  ["sports", /\b(sports?|games?|football|basketball|soccer|volleyball|baseball|athletics)\b/i],
  ["wellness", /\b(yoga|meditat\w*|wellness|mindful\w*|mental health)\b/i],
  ["workshop", /\b(workshops?|hands-on|tutorials?|bootcamps?)\b/i],
  ["arts", /\b(concerts?|music|shows?|performances?|art|museum|exhibit\w*|film|movies?|theat(er|re)|dance|plays?)\b/i],
  ["talk", /\b(talks?|lectures?|seminars?|speakers?|panels?|colloqui\w*)\b/i],
  ["social", /\b(part(y|ies)|social|mixers?|hang ?out|fun|meet people)\b/i],
  ["community", /\b(volunteer\w*|community|service)\b/i],
];

const FOOD = /\b(free food|food|pizza|lunch|dinner|snacks?|boba|hungry|eat|refreshments|breakfast)\b/i;

const FILLER = new Set(
  "a an the and or of at in on for with to from near around by is are any some what whats what's where who events event things thing stuff happening going on there me i im i'm want looking find show get free campus stanford please today tonight tomorrow weekend this next week now right rn soon anything evening morning afternoon later saturday sunday sat sun".split(" "),
);

/** No-model fallback: keyword rules. Good enough for "free food tonight" or "jazz this weekend". */
export function rulesAsk(text: string): AskFilter {
  const when = TIME_RULES.find(([, re]) => re.test(text))?.[0] ?? "upcoming";
  const freeFood = FOOD.test(text);
  const category = CATEGORY_RULES.find(([, re]) => re.test(text))?.[0];
  const tags = rulesEnrich({ title: text, description: "", sourceTags: [] }).tags;
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w) && !FOOD.test(w) && !CATEGORY_RULES.some(([, re]) => re.test(w)) && !TIME_RULES.some(([, re]) => re.test(w)));
  const search = tags.length === 0 && words.length ? words.join(" ") : undefined;
  return clean({ when, category, freeFood, tags, search });
}

function clean(filter: AskFilter): AskFilter {
  const out: AskFilter = { when: filter.when };
  if (filter.category) out.category = filter.category;
  if (filter.freeFood) out.freeFood = true;
  if (filter.tags?.length) out.tags = filter.tags;
  if (filter.search?.trim()) out.search = filter.search.trim().slice(0, 60);
  return out;
}

/** Validates the model's JSON; falls back field-by-field to the rules parse. */
export function parseAskOutput(content: string, fallback: AskFilter): AskFilter {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")) as Record<string, unknown>;
  } catch {
    return fallback;
  }
  if (!data || typeof data !== "object") return fallback;
  return clean({
    when: isWhen(data.when) ? data.when : fallback.when,
    category: data.category === null ? undefined : isCategory(data.category) ? data.category : fallback.category,
    freeFood: typeof data.freeFood === "boolean" ? data.freeFood : fallback.freeFood,
    tags: Array.isArray(data.tags) ? data.tags.filter(isInterest).slice(0, 3) : fallback.tags,
    search: data.search === null ? undefined : typeof data.search === "string" ? data.search : fallback.search,
  });
}
