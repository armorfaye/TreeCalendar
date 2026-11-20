import { isCategory, isInterest, type Category, type Interest } from "./categories";

export type TaggerInput = {
  title: string;
  description: string;
  organizer?: string;
  /** Source labels. Localist sends event types, subjects, and "audience:<name>" entries. */
  sourceTags: string[];
  sourceEventType?: string;
};

export type Enrichment = {
  category: Category;
  tags: Interest[];
  freeFood: boolean;
  forStudents: boolean;
};

export interface Enricher {
  enrich(inputs: TaggerInput[]): Promise<Enrichment[]>;
}

/** Localist "event_types" names (and similar labels from other sources) to our category. */
const SOURCE_TYPE_RULES: [Category, RegExp][] = [
  ["career", /career|job|recruit|internship|info(rmation)? session/i],
  ["sports", /athletic|sport|game|intramural|recreation|fitness/i],
  ["wellness", /wellness|health\/wellness|meditation|mindful/i],
  ["workshop", /workshop|training|class(?!\/seminar)|hands[- ]on/i],
  ["arts", /performance|concert|exhibition|film|screening|theat(er|re)|tour|reading|dance|music/i],
  ["talk", /lecture|presentation|talk|seminar|colloquium|conference|symposium|panel|forum/i],
  ["social", /social|reception|party|celebration|festival|mixer/i],
  ["community", /meeting|religious|service|volunteer|ceremony|community|cultural/i],
];

const TITLE_TYPE_RULES: [Category, RegExp][] = [
  ["career", /\b(career fair|info(rmation)? session|recruiting|internship|resume|coffee chat|networking night)\b/i],
  ["sports", /\b(vs\.?|versus|game day|tailgate|intramural|cardinal (football|basketball|soccer|volleyball|baseball)|big game)\b/i],
  ["wellness", /\b(yoga|meditation|mindfulness|wellness|mental health|recovery meeting|sleep|stress)\b/i],
  ["workshop", /\b(workshop|bootcamp|hands-on|tutorial|office hours|study (hall|session)|hackathon|build night)\b/i],
  ["arts", /\b(concert|recital|ensemble|orchestra|choir|chorus|symphony|jazz|a cappella|exhibition|gallery|museum|screening|film|theat(er|re)|play|musical|dance|poetry|open mic|art)\b/i],
  ["talk", /\b(lecture|talk|seminar|colloquium|symposium|panel|fireside|keynote|book (talk|launch)|in conversation|speaker|series)\b/i],
  ["social", /\b(party|mixer|social|formal|happy hour|game night|trivia|karaoke|celebration|festival|brunch|dinner|bbq|barbecue|study break)\b/i],
  ["community", /\b(volunteer|service|vigil|worship|mass|shabbat|iftar|potluck|town hall|community|cultural|heritage)\b/i],
];

const INTEREST_RULES: [Interest, RegExp][] = [
  ["ai", /\b(ai|a\.i\.|artificial intelligence|machine learning|ml|llms?|deep learning|computer science|cs ?\d{2,3}|robotics?|software|data science|algorithms?|hci)\b/i],
  ["startups", /\b(startups?|founders?|entrepreneur\w*|venture|vc|pitch|demo day|startx|bases|accelerator)\b/i],
  ["science", /\b(physics|chemistry|biology|neuroscience|astronomy|math(ematics)?|geolog\w*|ocean\w*|materials|quantum|science)\b/i],
  ["health", /\b(health|medic\w*|clinical|patients?|biomedical|psychiatr\w*|nursing|public health|disease|cancer)\b/i],
  ["climate", /\b(climate|sustainab\w*|energy|carbon|environment\w*|doerr|ecolog\w*)\b/i],
  ["policy", /\b(policy|law|legal|politic\w*|government|democracy|election|economics?|hoover|fsi|international relations)\b/i],
  ["humanities", /\b(history|philosoph\w*|literature|poetry|religio\w*|classics|linguistics|writing|book|author|humanities)\b/i],
  ["music", /\b(music\w*|concerts?|recitals?|orchestra|choir|chorus|symphony|jazz|a cappella|band|dj|bing concert)\b/i],
  ["visual-art", /\b(art|arts|exhibition|gallery|museum|cantor|anderson collection|film|screening|photograph\w*|design|printmaking)\b/i],
  ["athletics", /\b(athletics|football|basketball|soccer|volleyball|baseball|softball|swimming|tennis|track|rowing|water polo|gymnastics|cardinal (vs|v\.))\b/i],
  ["culture", /\b(cultural|heritage|diaspora|international students?|bechtel|asian|black|latin[aox]|indigenous|native|lgbtq\+?|queer|first-gen|identity)\b/i],
  ["service", /\b(volunteer\w*|service|haas center|nonprofit|social impact|mentor\w*|tutor\w*|community engaged)\b/i],
];

const FOOD = "(food|pizza|lunch|dinner|breakfast|brunch|snacks?|refreshments|boba|coffee|tea|donuts?|bagels?|tacos?|burritos?|ice cream|dessert|treats|catering|meal|bbq|barbecue|cookies|acai( bowls?)?|bowls|smoothies|pancakes|waffles|cupcakes|cake|sandwiches|ramen|dumplings|sushi|burgers|wings|food truck)";
const FREE_FOOD = new RegExp(
  [
    `\\bfree ${FOOD}\\b`,
    `\\b${FOOD} (will be |is |are )?(provided|served|available|included)\\b`,
    `\\b(light|complimentary) (refreshments|lunch|dinner|breakfast|snacks|bites)\\b`,
    `\\breception to follow\\b`,
    `\\b(lunch|dinner)( and | & )(learn|talk|discussion)\\b`,
  ].join("|"),
  "i",
);
const NO_FOOD = /\b(no|not) (food|refreshments|lunch|dinner)( (will be|is))? (provided|served)\b|\bbring your own (lunch|food)\b/i;

const STUDENT_AUDIENCE = /^audience:(students?|undergrad|graduate|everyone|general public|public|affiliates)/i;
const NON_STUDENT_AUDIENCE = /^audience:/i;
/** Only used when a listing has no audience labels; Stanford listings are open by default. */
const STAFF_ONLY_TEXT = /\b(faculty|staff|employees?|postdocs?|alumni|patients?|clinicians?)( members)? only\b|\bfor (faculty|staff|employees|alumni) only\b|\bnot open to students\b/i;
export const MAX_TAGS = 3;

/** Recruiting ads for paid studies and similar listings that aren't events a student would go to. */
const NOT_AN_EVENT = /\b(research study|clinical (trial|study)|participants needed|study volunteers|seeking participants|eligibility screening|bill due|payment due|deadline|last day to)\b/i;
/** Localist types for calendar dates rather than things to attend. */
const NOT_AN_EVENT_TYPE = /^(academic dates|student billing dates|deadline)/i;

/** Set by adapters whose source has an explicit "food provided" field (CardinalEngage). */
export const FOOD_PROVIDED_TAG = "food-provided";

export function isListingWorthShowing(input: Pick<TaggerInput, "title" | "sourceEventType">): boolean {
  return !NOT_AN_EVENT.test(input.title) && !NOT_AN_EVENT_TYPE.test(input.sourceEventType ?? "");
}

function categoryOf(input: TaggerInput): Category {
  const labels = [input.sourceEventType, ...input.sourceTags.filter((t) => !NON_STUDENT_AUDIENCE.test(t))].filter((t): t is string => !!t);
  for (const label of labels) {
    for (const [category, re] of SOURCE_TYPE_RULES) if (re.test(label)) return category;
  }
  for (const [category, re] of TITLE_TYPE_RULES) if (re.test(input.title)) return category;
  return "other";
}

export function rulesEnrich(input: TaggerInput): Enrichment {
  const labels = input.sourceTags.filter((t) => !NON_STUDENT_AUDIENCE.test(t));
  const text = [input.title, input.organizer ?? "", labels.join(" "), input.description.slice(0, 1500)].join("\n");
  const audiences = input.sourceTags.filter((t) => NON_STUDENT_AUDIENCE.test(t));
  const forStudents = audiences.length > 0 ? audiences.some((t) => STUDENT_AUDIENCE.test(t)) : !STAFF_ONLY_TEXT.test(text);
  return {
    category: categoryOf(input),
    tags: topicsOf(input, labels),
    freeFood: input.sourceTags.includes(FOOD_PROVIDED_TAG) || (FREE_FOOD.test(text) && !NO_FOOD.test(text)),
    forStudents,
  };
}

/** Title and labels say what an event is about; long descriptions mention everything, so only their opening counts. */
function topicsOf(input: TaggerInput, labels: string[]): Interest[] {
  const strong = [input.title, labels.join(" ")].join("\n");
  const weak = [input.organizer ?? "", input.description.slice(0, 280)].join("\n");
  const ranked = INTEREST_RULES.map(([id, re]) => ({ id, score: (re.test(strong) ? 2 : 0) + (re.test(weak) ? 1 : 0) })).filter((t) => t.score > 0);
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_TAGS)
    .map((t) => t.id);
}

export const rulesEnricher: Enricher = { enrich: async (inputs) => inputs.map(rulesEnrich) };

/** Keeps only known ids from a model's answer; anything malformed falls back to the rules result. */
export function sanitizeEnrichment(value: unknown, fallback: Enrichment): Enrichment {
  if (!value || typeof value !== "object") return fallback;
  const v = value as Record<string, unknown>;
  return {
    category: isCategory(v.category) ? v.category : fallback.category,
    tags: Array.isArray(v.tags) ? [...new Set(v.tags.filter(isInterest))] : fallback.tags,
    freeFood: typeof v.freeFood === "boolean" ? v.freeFood : fallback.freeFood,
    forStudents: typeof v.forStudents === "boolean" ? v.forStudents : fallback.forStudents,
  };
}
