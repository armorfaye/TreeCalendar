/**
 * The Stanford resource index: a real, small crawl of public *.stanford.edu sites
 * (scripts/crawl-stanford.mts -> scripts/build_stanford_index.py -> src/data/stanford-index.json).
 * Categories, topics and impact tags are auto-derived from page text; each impact tag carries
 * the sentence it came from, and a place only exists when a page states where the office is.
 */
import raw from "@/data/stanford-index.json";

export type ImpactTag = { tag: string; evidence: string };
export type Deadline = { date: string; yearStated: boolean; text: string; url: string };
export type Place = { name: string; lat: number; lng: number; address: string; placeUrl: string; evidence: string; pageUrl: string };

export type Node = {
  id: string;
  /** "organizer" and "event" nodes are added at runtime from live events (see lib/event-graph.ts). */
  kind: "site" | "resource" | "organizer" | "event";
  name: string;
  url: string;
  host: string;
  parent?: string;
  description: string;
  category: string;
  pages: number;
  topics: string[];
  impact: ImpactTag[];
  inbound: number;
  place?: Place;
  deadlines?: Deadline[];
  /** Event nodes only. */
  eventId?: string;
  startTime?: number;
  venue?: string | null;
};
export type Edge = { s: string; t: string; kind: "link" | "part" | "topic" | "event"; w: number; shared?: string[] };
export type Category = { id: string; label: string; color: string };
export type Venue = { id: number; name: string; lat: number; lng: number; address: string; url: string; campusMap?: string };

type Index = {
  builtAt: string;
  crawl: { crawledAt: string; pages: number; hosts: number; requested: number; robotsSkipped: number; userAgent: string };
  categories: Category[];
  impactTags: { id: string; label: string }[];
  nodes: Node[];
  edges: Edge[];
  words: { text: string; count: number }[];
  places: Venue[];
  placesSource: string;
};

export const INDEX = raw as unknown as Index;
export const NODES = INDEX.nodes;
export const EDGES = INDEX.edges;
export const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));
/** Live events and their organizers in the Explore graph (lib/event-graph.ts). */
export const EVENTS_CATEGORY: Category = { id: "events", label: "Events & organizers", color: "#B1040E" };
export const CATEGORY_BY_ID = new Map([...INDEX.categories, EVENTS_CATEGORY].map((c) => [c.id, c]));
export const IMPACT_LABEL = new Map(INDEX.impactTags.map((t) => [t.id, t.label]));
export const categoryColor = (id: string) => CATEGORY_BY_ID.get(id)?.color ?? "#6B7078";

export const STATS = {
  pages: INDEX.crawl.pages,
  sites: NODES.filter((n) => n.kind === "site").length,
  resources: NODES.filter((n) => n.kind === "resource").length,
  connections: EDGES.length,
  located: NODES.filter((n) => n.place).length,
  deadlines: NODES.reduce((k, n) => k + (n.deadlines?.length ?? 0), 0),
  venues: INDEX.places.length,
  crawledAt: INDEX.crawl.crawledAt,
};

/** Neighbors of a node with the reason they're connected. */
export function neighbors(id: string): { node: Node; edge: Edge }[] {
  const out: { node: Node; edge: Edge }[] = [];
  for (const e of EDGES) {
    const other = e.s === id ? e.t : e.t === id ? e.s : null;
    const node = other ? NODE_BY_ID.get(other) : undefined;
    if (node) out.push({ node, edge: e });
  }
  return out.sort((a, b) => b.edge.w - a.edge.w);
}

const STOP = new Set("a an the and or of to in on for with by at from is are i im i'm me my want would like to get find looking need some any about into how what who where can".split(" "));
export const queryTerms = (q: string) =>
  q
    .toLowerCase()
    .split(/[^a-z0-9\-]+/)
    .filter((w) => w.length > 2 && !STOP.has(w));

/** Light stemming so "fellowships" matches "fellowship", "researching" matches "research". */
const stem = (w: string) => w.replace(/(ies)$/, "y").replace(/(ing|ers|er|es|s)$/, "");

/** Plain-language interests -> impact tags they imply. */
const NEED_TO_IMPACT: [RegExp, string][] = [
  [/money|afford|cost|broke|financ|tuition|rent|emergency|pay\b|paid/i, "financial"],
  [/first[- ]?gen|low[- ]income|\bfli\b|scholarship/i, "fli"],
  [/disab|accommodat|accessib|adhd|neurodiver|deaf|blind/i, "accessibility"],
  [/research|lab\b|labs\b/i, "funded-research"],
  [/fellowship|scholarship|grant|fund/i, "fellowships"],
  [/free\b/i, "free"],
  [/mentor|advis|coach|guidance/i, "mentorship"],
  [/food|hungry|meal|grocer|pantry/i, "food"],
  [/belong|lonely|community|friends|identity|culture/i, "community"],
  [/stress|anxi|mental|wellbeing|well-being|therap|counsel|burn/i, "wellbeing"],
];

export type Match = { node: Node; score: number; why: string[] };

/**
 * Rank resources for a free-text description of interests/needs. Every reason in `why` is a
 * real field of the node (a topic, an impact tag + its quoted evidence, its category).
 */
export function recommend(text: string, opts: { limit?: number; kinds?: Node["kind"][] } = {}): Match[] {
  const terms = queryTerms(text);
  const stems = terms.map(stem);
  const needs = NEED_TO_IMPACT.filter(([rx]) => rx.test(text)).map(([, t]) => t);
  const out: Match[] = [];
  for (const n of NODES) {
    if (opts.kinds && !opts.kinds.includes(n.kind)) continue;
    const words = (x: string) => new Set(x.toLowerCase().split(/[^a-z0-9\-]+/).filter(Boolean).flatMap((w) => [stem(w), ...w.split("-").map(stem)]));
    const hay = words(`${n.name} ${n.description} ${n.topics.join(" ")}`);
    const nameWords = words(n.name);
    const why: string[] = [];
    let score = 0;
    const hitTopics = n.topics.filter((t) => {
      const tw = words(t);
      return stems.some((s) => s.length > 2 && tw.has(s));
    });
    if (hitTopics.length) {
      score += 3 * hitTopics.length;
      why.push(`Known for ${hitTopics.slice(0, 3).map((t) => `“${t}”`).join(", ")}`);
    }
    const nameHits = stems.filter((s) => s.length > 2 && nameWords.has(s));
    if (nameHits.length) score += 4 * nameHits.length;
    const textHits = stems.filter((s) => s.length > 2 && hay.has(s) && !nameHits.includes(s));
    score += textHits.length;
    if (!hitTopics.length && textHits.length) why.push(`Mentions ${textHits.slice(0, 3).map((s) => `“${terms[stems.indexOf(s)]}”`).join(", ")}`);
    for (const need of needs) {
      const tag = n.impact.find((i) => i.tag === need);
      if (tag) {
        score += 3;
        why.push(`${IMPACT_LABEL.get(need)}: “${tag.evidence.slice(0, 160)}${tag.evidence.length > 160 ? "…" : ""}”`);
      }
    }
    if (score <= 0) continue;
    if (n.kind === "resource") score += 0.5;
    out.push({ node: n, score, why });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, opts.limit ?? 20);
}

/**
 * "Something unexpected": a resource in a category the top matches don't cover, that shares a
 * topic or a link with one of them, preferring places few indexed sites link to.
 */
export function unexpected(matches: Match[], seed = Math.random()): { node: Node; via: Node; reason: string } | null {
  const seen = new Set(matches.map((m) => m.node.category));
  const ids = new Set(matches.map((m) => m.node.id));
  const pool: { node: Node; via: Node; reason: string; w: number }[] = [];
  for (const m of matches.slice(0, 8)) {
    for (const { node, edge } of neighbors(m.node.id)) {
      if (ids.has(node.id) || seen.has(node.category)) continue;
      const reason =
        edge.kind === "topic" && edge.shared?.length
          ? `shares “${edge.shared[0]}” with ${m.node.name}`
          : edge.kind === "part"
            ? `is part of ${m.node.name}`
            : `is linked from ${m.node.name}'s website`;
      pool.push({ node, via: m.node, reason, w: 1 / (1 + node.inbound) });
    }
  }
  if (!pool.length) {
    const cand = NODES.filter((n) => !seen.has(n.category) && n.impact.length);
    if (!cand.length) return null;
    const node = cand[Math.floor(seed * cand.length)];
    return { node, via: node, reason: `is in a part of Stanford outside what you searched (${CATEGORY_BY_ID.get(node.category)?.label})` };
  }
  pool.sort((a, b) => b.w - a.w);
  const pick = pool[Math.floor(seed * Math.min(6, pool.length))];
  return { node: pick.node, via: pick.via, reason: pick.reason };
}

/** Valuable and easy to miss: has social-impact evidence, few indexed sites link to it. */
export function hiddenResources(limit = 12): Node[] {
  const PRIORITY = ["financial", "fli", "food", "accessibility", "funded-research", "fellowships", "mentorship", "free", "wellbeing", "community"];
  return NODES.filter((n) => n.impact.some((i) => PRIORITY.slice(0, 8).includes(i.tag)))
    .map((n) => ({ n, s: n.impact.length * 2 + (n.kind === "resource" ? 2 : 0) - Math.log2(1 + n.inbound) * 1.5 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.n);
}
