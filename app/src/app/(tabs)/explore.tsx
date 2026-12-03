import { useQuery } from "convex/react";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/icon";
import { KnowledgeGraph } from "@/components/knowledge-graph";
import { colors, radius, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { GRAPH_CATEGORIES, buildGraph, matchEvents, type Graph } from "@/lib/event-graph";
import { CATEGORY_BY_ID, IMPACT_LABEL, INDEX, NODE_BY_ID, STATS, categoryColor, queryTerms, recommend, type Node } from "@/lib/stanford-index";

const open = (url: string) => (Platform.OS === "web" ? window.open(url, "_blank", "noopener") : WebBrowser.openBrowserAsync(url));

export default function ExploreScreen() {
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const { width, height } = useWindowDimensions();
  const wide = width >= 980;
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(focus && NODE_BY_ID.has(focus) ? focus : null);
  const [lastFocus, setLastFocus] = useState(focus);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const live = useQuery(api.explore.events);
  // Rebuild (and re-run the layout) only when the set of events changes, not on every field edit.
  const signature = live ? live.map((e) => e._id).join(",") : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const graph = useMemo(() => buildGraph(live), [signature]);

  if (focus !== lastFocus) {
    setLastFocus(focus);
    if (focus && NODE_BY_ID.has(focus)) setSelected(focus);
  }

  const matches = useMemo(() => {
    if (query.trim().length <= 1) return [];
    const events = matchEvents(graph, queryTerms(query)).map((node) => ({ node, score: 0, why: [node.kind === "event" ? node.description : "Organizer"] }));
    return [...recommend(query, { limit: 40 }), ...events.slice(0, 200)];
  }, [query, graph]);
  const highlighted = useMemo(() => new Set(matches.map((m) => m.node.id)), [matches]);
  const node = selected ? graph.byId.get(selected) : undefined;
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const n of graph.nodes) if (n.kind !== "organizer") c.set(n.category, (c.get(n.category) ?? 0) + 1);
    return c;
  }, [graph]);
  const maxWord = INDEX.words[0]?.count ?? 1;

  const toggle = (id: string) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const graphHeight = wide ? Math.max(520, height - 260) : 460;

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={{ flex: 1, minWidth: 260 }}>
            <Text style={type.screenTitle}>Explore</Text>
            <Text style={[type.meta, { color: colors.muted, marginTop: 2 }]}>
              How Stanford’s offices, labs, programs, communities and upcoming events link to each other, mapped from {STATS.pages.toLocaleString()} public pages and every event on
              TreeCalendar.
            </Text>
          </View>
          <View style={styles.stats}>
            <Stat n={STATS.sites} label="sites" />
            <Stat n={STATS.resources} label="programs & resources" />
            <Stat n={graph.eventCount} label="upcoming events" />
            <Stat n={graph.edges.length} label="connections" />
          </View>
        </View>

        <View style={styles.searchRow}>
          <Icon name="search" size={18} color={colors.subtle} />
          <TextInput
            value={query}
            onChangeText={(q) => {
              setQuery(q);
              setSelected(null);
            }}
            placeholder="Light up a topic: climate, first-gen, robotics, writing, food…"
            placeholderTextColor={colors.subtle}
            style={styles.search}
          />
          {query ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8}>
              <Icon name="x" size={16} color={colors.subtle} />
            </Pressable>
          ) : null}
        </View>
        {query.trim().length > 1 ? (
          <Text style={[type.meta, { color: colors.muted, marginBottom: space.sm }]}>
            {matches.length ? `${matches.length} lit up. Click one to see why it’s connected.` : "Nothing in the index matches that yet."}
          </Text>
        ) : null}

        <View style={styles.legend}>
          {GRAPH_CATEGORIES.map((c) => {
            const off = hidden.has(c.id);
            return (
              <Pressable key={c.id} onPress={() => toggle(c.id)} style={[styles.legendItem, off && { opacity: 0.4 }]}>
                <View style={[styles.dot, { backgroundColor: c.color }]} />
                <Text style={type.tag}>
                  {c.label} <Text style={{ color: colors.subtle }}>{counts.get(c.id) ?? 0}</Text>
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.stage, wide && { flexDirection: "row" }]}>
          <View style={{ flex: 1 }}>
            <KnowledgeGraph
              selected={selected}
              highlighted={highlighted}
              hiddenCategories={hidden}
              onSelect={setSelected}
              height={graphHeight}
              graphNodes={graph.nodes}
              graphEdges={graph.edges}
            />
          </View>
          <View style={[styles.panel, wide ? { width: 340, maxHeight: graphHeight } : { marginTop: space.md }]}>
            {node ? (
              <ScrollView>
                <NodeDetail graph={graph} id={node.id} onSelect={setSelected} onTopic={(t) => setQuery(t)} />
              </ScrollView>
            ) : matches.length ? (
              <ScrollView>
                <Text style={styles.panelTitle}>Lit up for “{query}”</Text>
                {matches.slice(0, 15).map((m) => (
                  <Pressable key={m.node.id} onPress={() => setSelected(m.node.id)} style={styles.row}>
                    <View style={[styles.dot, { backgroundColor: categoryColor(m.node.category) }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={type.label} numberOfLines={1}>
                        {m.node.name}
                      </Text>
                      {m.why[0] ? (
                        <Text style={[type.tag, { color: colors.muted }]} numberOfLines={2}>
                          {m.why[0]}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            ) : (
              <View>
                <Text style={styles.panelTitle}>Pick a node</Text>
                <Text style={[type.meta, { color: colors.muted }]}>
                  Each dot is a Stanford website, a program page on one, or an upcoming event. Lines are real hyperlinks between sites; dashed teal lines join sites that write about the same things.
                  Small red dots are events, clustered around the site or organizer that runs them. Bigger dots are linked from more of Stanford.
                </Text>
                <Text style={[styles.panelTitle, { marginTop: space.lg }]}>Start with</Text>
                {["flissc.stanford.edu", "haas.stanford.edu", "oae.stanford.edu", "undergradresearch.stanford.edu", "ai.stanford.edu"]
                  .map((id) => NODE_BY_ID.get(id))
                  .filter((n) => !!n)
                  .map((n) => (
                    <Pressable key={n!.id} onPress={() => setSelected(n!.id)} style={styles.row}>
                      <View style={[styles.dot, { backgroundColor: categoryColor(n!.category) }]} />
                      <Text style={type.label}>{n!.name}</Text>
                    </Pressable>
                  ))}
              </View>
            )}
          </View>
        </View>

        <Text style={[type.detailTitle, { marginTop: space.xxl }]}>What Stanford talks about</Text>
        <Text style={[type.meta, { color: colors.muted, marginBottom: space.md }]}>
          The phrases that most set each indexed site apart, sized by how many sites they characterize. Tap one to light it up in the graph.
        </Text>
        <View style={styles.cloud}>
          {INDEX.words.map((w, i) => {
            const t = w.count / maxWord;
            const size = 12 + Math.round(t * 22);
            const tint = [colors.ink, colors.brand, "#175E54", "#007C92", "#5D4B3C"][i % 5];
            const on = query.toLowerCase() === w.text;
            return (
              <Pressable key={w.text} onPress={() => setQuery(on ? "" : w.text)}>
                <Text style={{ fontSize: size, lineHeight: size * 1.25, color: tint, opacity: on ? 1 : 0.55 + t * 0.45, fontWeight: t > 0.5 ? "600" : "400", textDecorationLine: on ? "underline" : "none" }}>
                  {w.text}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[type.tag, { color: colors.subtle, marginTop: space.lg }]}>
          Index built {new Date(INDEX.builtAt).toLocaleDateString()} from {STATS.pages} pages on {INDEX.crawl.hosts} *.stanford.edu sites, crawled politely (robots.txt respected, 1 request/second per site).
          Categories and topics are assigned automatically from page text, so some will be off. A representative sample, not all of Stanford.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[type.detailTitle, type.numeric, { color: colors.brand }]}>{n.toLocaleString()}</Text>
      <Text style={[type.tag, { color: colors.muted }]}>{label}</Text>
    </View>
  );
}

function EventDetail({ graph, n, onSelect }: { graph: Graph; n: Node; onSelect: (id: string) => void }) {
  const host = n.parent ? graph.byId.get(n.parent) : undefined;
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <View style={[styles.dot, { backgroundColor: categoryColor(n.category) }]} />
        <Text style={[type.tag, { color: colors.muted }]}>Upcoming event</Text>
      </View>
      <Text style={type.detailTitle}>{n.name}</Text>
      <Text style={[type.meta, { color: colors.muted, marginVertical: space.sm }]}>{n.description}</Text>
      <View style={styles.btnRow}>
        <Pressable style={styles.btn} onPress={() => router.push(`/event/${n.eventId}`)}>
          <Icon name="chevron-right" size={14} color={colors.white} />
          <Text style={[type.label, { color: colors.white }]}>Open event</Text>
        </Pressable>
        <Pressable style={[styles.btn, styles.btnGhost]} onPress={() => open(n.url)}>
          <Icon name="external-link" size={14} color={colors.brand} />
          <Text style={[type.label, { color: colors.brand }]}>Original listing</Text>
        </Pressable>
      </View>
      {host ? (
        <View style={{ marginTop: space.md }}>
          <Text style={styles.panelTitle}>Run by</Text>
          <Pressable onPress={() => onSelect(host.id)} style={styles.row}>
            <View style={[styles.dot, { backgroundColor: categoryColor(host.category) }]} />
            <Text style={[type.label, { flex: 1 }]} numberOfLines={1}>
              {host.name}
            </Text>
            <Icon name="chevron-right" size={14} color={colors.subtle} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function EventList({ list, onSelect }: { list: { node: Node }[]; onSelect: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 8);
  return (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.panelTitle}>
        Upcoming events <Text style={{ color: colors.subtle }}>{list.length}</Text>
      </Text>
      {shown.map(({ node: m }) => (
        <Pressable key={m.id} onPress={() => onSelect(m.id)} style={styles.row}>
          <View style={[styles.dot, { backgroundColor: categoryColor(m.category) }]} />
          <View style={{ flex: 1 }}>
            <Text style={type.label} numberOfLines={1}>
              {m.name}
            </Text>
            <Text style={[type.tag, { color: colors.muted }]} numberOfLines={1}>
              {m.description}
            </Text>
          </View>
          <Icon name="chevron-right" size={14} color={colors.subtle} />
        </Pressable>
      ))}
      {list.length > shown.length ? (
        <Pressable onPress={() => setAll(true)} style={styles.row}>
          <Text style={[type.label, { color: colors.brand }]}>Show all {list.length}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function NodeDetail({ graph, id, onSelect, onTopic }: { graph: Graph; id: string; onSelect: (id: string) => void; onTopic: (t: string) => void }) {
  const n = graph.byId.get(id)!;
  const near = graph.neighbors(id);
  const events = near.filter((x) => x.edge.kind === "event" && x.node.kind === "event");
  if (n.kind === "event") return <EventDetail graph={graph} n={n} onSelect={onSelect} />;
  if (n.kind === "organizer")
    return (
      <View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
          <View style={[styles.dot, { backgroundColor: categoryColor(n.category) }]} />
          <Text style={[type.tag, { color: colors.muted }]}>Organizer · not in the site index yet</Text>
        </View>
        <Text style={type.detailTitle}>{n.name}</Text>
        <Text style={[type.meta, { color: colors.muted, marginTop: space.xs }]}>{n.description}</Text>
        <EventList list={events} onSelect={onSelect} />
      </View>
    );
  const groups: [string, typeof near][] = [
    ["Programs on this site", near.filter((x) => x.edge.kind === "part" && x.node.parent === id)],
    ["Part of", near.filter((x) => x.edge.kind === "part" && x.node.id === n.parent)],
    ["Writes about the same things", near.filter((x) => x.edge.kind === "topic")],
    ["Linked by hyperlink", near.filter((x) => x.edge.kind === "link")],
  ];
  const cat = CATEGORY_BY_ID.get(n.category);
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <View style={[styles.dot, { backgroundColor: cat?.color }]} />
        <Text style={[type.tag, { color: colors.muted }]}>
          {cat?.label} · {n.kind === "site" ? `${n.pages} pages indexed` : "program page"} · linked from {n.inbound} site{n.inbound === 1 ? "" : "s"}
        </Text>
      </View>
      <Text style={type.detailTitle}>{n.name}</Text>
      <Text style={[type.tag, { color: colors.subtle, marginBottom: space.sm }]}>{n.host}</Text>
      {n.description ? <Text style={[type.meta, { marginBottom: space.sm }]}>{n.description}</Text> : null}
      <View style={styles.btnRow}>
        <Pressable style={styles.btn} onPress={() => open(n.url)}>
          <Icon name="external-link" size={14} color={colors.white} />
          <Text style={[type.label, { color: colors.white }]}>Visit site</Text>
        </Pressable>
        {n.place ? (
          <Pressable style={[styles.btn, styles.btnGhost]} onPress={() => router.push({ pathname: "/map", params: { focus: n.id } })}>
            <Icon name="map-pin" size={14} color={colors.brand} />
            <Text style={[type.label, { color: colors.brand }]}>{n.place.name}</Text>
          </Pressable>
        ) : null}
      </View>
      {n.topics.length ? (
        <View style={styles.chips}>
          {n.topics.slice(0, 6).map((t) => (
            <Pressable key={t} onPress={() => onTopic(t)} style={styles.topic}>
              <Text style={type.tag}>{t}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {n.impact.length ? (
        <View style={{ marginTop: space.sm }}>
          {n.impact.slice(0, 4).map((i) => (
            <View key={i.tag} style={styles.impact}>
              <Text style={[type.label, { color: colors.gold }]}>{IMPACT_LABEL.get(i.tag)}</Text>
              <Text style={[type.tag, { color: colors.muted }]} numberOfLines={3}>
                “{i.evidence}”
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {n.deadlines?.length ? (
        <View style={{ marginTop: space.sm }}>
          <Text style={styles.panelTitle}>Dates on the site</Text>
          {n.deadlines.map((d) => (
            <Text key={d.date} style={[type.tag, { marginBottom: 4 }]} numberOfLines={3}>
              <Text style={{ fontWeight: "600" }}>{new Date(d.date + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</Text> — {d.text}
            </Text>
          ))}
        </View>
      ) : null}
      {events.length ? <EventList list={events} onSelect={onSelect} /> : null}
      {groups.map(([title, list]) =>
        list.length ? (
          <View key={title} style={{ marginTop: space.md }}>
            <Text style={styles.panelTitle}>
              {title} <Text style={{ color: colors.subtle }}>{list.length}</Text>
            </Text>
            {list.slice(0, 8).map(({ node: m, edge }) => (
              <Pressable key={m.id} onPress={() => onSelect(m.id)} style={styles.row}>
                <View style={[styles.dot, { backgroundColor: categoryColor(m.category) }]} />
                <View style={{ flex: 1 }}>
                  <Text style={type.label} numberOfLines={1}>
                    {m.name}
                  </Text>
                  {edge.shared?.length ? <Text style={[type.tag, { color: colors.muted }]}>both: {edge.shared.join(", ")}</Text> : null}
                </View>
                <Icon name="chevron-right" size={14} color={colors.subtle} />
              </Pressable>
            ))}
          </View>
        ) : null,
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingBottom: 48, width: "100%", maxWidth: 1360, alignSelf: "center" },
  header: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: space.lg, marginBottom: space.lg },
  stats: { flexDirection: "row", gap: space.xl },
  stat: { alignItems: "flex-start" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.input,
    borderWidth: 0.5,
    borderColor: colors.lineStrong,
    paddingHorizontal: space.md,
    height: 44,
    marginBottom: space.sm,
  },
  search: { flex: 1, fontSize: 15, color: colors.ink, outlineStyle: "none" } as object,
  legend: { flexDirection: "row", flexWrap: "wrap", gap: space.md, marginBottom: space.md },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  stage: { gap: space.md },
  panel: { backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 0.5, borderColor: colors.line, padding: space.lg },
  panelTitle: { ...type.label, color: colors.muted, marginBottom: space.xs, textTransform: "uppercase", letterSpacing: 0.4, fontSize: 11 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 7 },
  btnRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginBottom: space.sm },
  btn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.brand, borderRadius: radius.button, paddingHorizontal: 12, height: 34 },
  btnGhost: { backgroundColor: colors.brandSoft },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  topic: { backgroundColor: colors.secondary, borderRadius: radius.tag, paddingHorizontal: 8, paddingVertical: 3 },
  impact: { borderLeftWidth: 2, borderLeftColor: colors.gold, paddingLeft: space.sm, marginBottom: space.sm },
  cloud: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 14, rowGap: 4, backgroundColor: colors.surface, borderRadius: radius.card, padding: space.xl, borderWidth: 0.5, borderColor: colors.line },
});
