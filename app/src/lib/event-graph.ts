/**
 * Puts every upcoming event into the Explore graph. Each event hangs off the Stanford site it belongs
 * to: matched by its link's host (e.g. economics.stanford.edu) or by its organizer's name. Otherwise
 * it hangs off a node for its organizer, or for its source when there's no organizer.
 */
import { EDGES, EVENTS_CATEGORY, INDEX, NODES, type Category, type Edge, type Node } from "@/lib/stanford-index";

export type GraphEvent = { _id: string; title: string; startTime: number; venue: string | null; organizer: string | null; source: string; url: string; category: string };

export { EVENTS_CATEGORY };
export const GRAPH_CATEGORIES: Category[] = [...INDEX.categories, EVENTS_CATEGORY];

/** Hosts that list everyone's events, so an event linking there says nothing about who runs it. */
const AGGREGATOR_HOSTS = new Set(["events.stanford.edu", "lu.ma", "luma.com", "www.eventbrite.com", "eventbrite.com", "gostanford.com", "grove.stanford.edu", "cardinalengage.stanford.edu", "email.invalid"]);

const SOURCE_NAMES: [RegExp, string][] = [
  [/^localist$/, "Stanford Events (events.stanford.edu)"],
  [/^gostanford$/, "Stanford Athletics"],
  [/^grove$/, "Grove student groups"],
  [/^luma/, "Luma"],
  [/^email:assu-undergrads@/, "ASSU · In The Cards"],
  [/^email:/, "Mailing lists"],
  [/^eventbrite$/, "Eventbrite"],
  [/^cardinalengage$/, "CardinalEngage"],
];

const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/^(stanford university |stanford |the )/, "")
    .trim();

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
};

const SITE_BY_HOST = new Map(NODES.filter((n) => n.kind === "site").map((n) => [n.host.toLowerCase(), n]));
const SITE_BY_NAME = new Map(NODES.filter((n) => n.kind === "site").map((n) => [key(n.name), n]));

export type Graph = {
  nodes: Node[];
  edges: Edge[];
  byId: Map<string, Node>;
  neighbors: (id: string) => { node: Node; edge: Edge }[];
  eventCount: number;
};

function hubFor(e: GraphEvent): { site?: Node; id: string; name: string; url: string } {
  const host = hostOf(e.url);
  const byHost = !AGGREGATOR_HOSTS.has(host) ? (SITE_BY_HOST.get(host) ?? SITE_BY_HOST.get(host.replace(/^www\./, ""))) : undefined;
  if (byHost) return { site: byHost, id: byHost.id, name: byHost.name, url: byHost.url };
  const byName = e.organizer ? SITE_BY_NAME.get(key(e.organizer)) : undefined;
  if (byName) return { site: byName, id: byName.id, name: byName.name, url: byName.url };
  if (e.organizer?.trim()) return { id: `org:${key(e.organizer)}`, name: e.organizer.trim(), url: e.url };
  const named = SOURCE_NAMES.find(([rx]) => rx.test(e.source))?.[1];
  if (named) return { id: `org:source:${named}`, name: named, url: e.url };
  return host ? { id: `org:host:${host}`, name: host.replace(/^www\./, ""), url: `https://${host}/` } : { id: "org:other", name: "Other sources", url: e.url };
}

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function buildGraph(events: GraphEvent[] | null | undefined): Graph {
  const nodes: Node[] = [...NODES];
  const edges: Edge[] = [...EDGES];
  const organizers = new Map<string, Node>();
  for (const e of events ?? []) {
    const hub = hubFor(e);
    if (!hub.site && !organizers.has(hub.id)) {
      const org: Node = { id: hub.id, kind: "organizer", name: hub.name, url: hub.url, host: hostOf(hub.url), description: "", category: EVENTS_CATEGORY.id, pages: 0, topics: [], impact: [], inbound: 0 };
      organizers.set(hub.id, org);
      nodes.push(org);
    }
    const id = `event:${e._id}`;
    nodes.push({
      id,
      kind: "event",
      name: e.title,
      url: e.url,
      host: hostOf(e.url),
      parent: hub.id,
      description: [when(e.startTime), e.venue].filter(Boolean).join(" · "),
      category: EVENTS_CATEGORY.id,
      pages: 0,
      topics: [],
      impact: [],
      inbound: 0,
      eventId: e._id,
      startTime: e.startTime,
      venue: e.venue,
    });
    edges.push({ s: hub.id, t: id, kind: "event", w: 1 });
  }
  const counts = new Map<string, number>();
  for (const e of edges) if (e.kind === "event") counts.set(e.s, (counts.get(e.s) ?? 0) + 1);
  for (const org of organizers.values()) {
    const n = counts.get(org.id) ?? 0;
    org.description = `${n} upcoming event${n === 1 ? "" : "s"} on TreeCalendar.`;
    org.inbound = n;
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map<string, Edge[]>();
  for (const e of edges) {
    for (const end of [e.s, e.t]) {
      if (!adj.has(end)) adj.set(end, []);
      adj.get(end)!.push(e);
    }
  }
  const neighbors = (id: string) =>
    (adj.get(id) ?? [])
      .map((edge) => ({ node: byId.get(edge.s === id ? edge.t : edge.s)!, edge }))
      .filter((x) => x.node)
      .sort((a, b) => b.edge.w - a.edge.w || (a.node.startTime ?? 0) - (b.node.startTime ?? 0));
  return { nodes, edges, byId, neighbors, eventCount: events?.length ?? 0 };
}

/** Event nodes whose title, venue or organizer contains every search word. */
export function matchEvents(graph: Graph, terms: string[]): Node[] {
  if (!terms.length) return [];
  return graph.nodes.filter((n) => {
    if (n.kind !== "event" && n.kind !== "organizer") return false;
    const text = `${n.name} ${n.venue ?? ""} ${n.kind === "event" ? (graph.byId.get(n.parent!)?.name ?? "") : ""}`.toLowerCase();
    return terms.every((t) => text.includes(t));
  });
}
