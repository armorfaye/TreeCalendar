import { useQuery } from "convex/react";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { CategoryDot, ImpactPill, NodeActions, ResourceCard, openUrl } from "@/components/discover/resource-card";
import { EventCard, type EventCardData } from "@/components/event-card";
import { Icon } from "@/components/icon";
import { Brand, Chip, Screen } from "@/components/ui";
import { colors, layout, radius, shadow, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { useFollows } from "@/lib/follows";
import { INDEX, NODES, NODE_BY_ID, STATS, hiddenResources, queryTerms, recommend, unexpected, type Match } from "@/lib/stanford-index";

const EXAMPLES = [
  "I'm first-gen and want paid summer research in climate",
  "I need help paying for textbooks and food",
  "Looking for a community for Latinx engineers",
  "AI ethics and policy, free Thursday evenings",
  "I have ADHD and want study support",
];

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "Thursday evenings", "weekend": a simple client-side time filter on matched events. */
function availability(text: string) {
  const t = text.toLowerCase();
  const days = DAYS.map((d, i) => (t.includes(d) ? i : -1)).filter((i) => i >= 0);
  if (/weekend/.test(t)) days.push(0, 6);
  const evening = /evening|night|after (class|5|6)/.test(t);
  const morning = /morning/.test(t);
  if (!days.length && !evening && !morning) return null;
  const label = [days.length ? days.map((d) => DAYS[d][0].toUpperCase() + DAYS[d].slice(1, 3)).join("/") : "", evening ? "evenings" : morning ? "mornings" : ""]
    .filter(Boolean)
    .join(" ");
  return {
    label,
    test: (e: EventCardData) => {
      const d = new Date(e.startTime);
      if (days.length && !days.includes(d.getDay())) return false;
      if (evening && d.getHours() < 17) return false;
      if (morning && d.getHours() >= 12) return false;
      return true;
    },
  };
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export default function Discover() {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [need, setNeed] = useState<string | null>(null);
  const [roll, setRoll] = useState(() => Math.random());
  const follows = useFollows();

  const upcoming = useQuery(api.events.feed, { filter: { when: "upcoming" } });
  const matches: Match[] = useMemo(() => (query ? recommend(query, { limit: 12 }) : []), [query]);
  const terms = useMemo(() => queryTerms(query).slice(0, 4).join(" "), [query]);
  const events = useQuery(api.events.feed, terms ? { filter: { when: "upcoming", search: terms } } : "skip");
  const avail = useMemo(() => availability(query), [query]);
  const shownEvents = useMemo(() => {
    if (!events) return [];
    const timed = avail ? events.filter(avail.test) : events;
    return (timed.length ? timed : events).slice(0, 5);
  }, [events, avail]);

  const surprise = useMemo(() => {
    let base = matches;
    if (!base.length && follows.topics.length) base = recommend(follows.topics.join(" "), { limit: 8 });
    if (!base.length && follows.nodes.length) {
      const n = NODE_BY_ID.get(follows.nodes[0]);
      if (n) base = recommend(`${n.name} ${n.topics.join(" ")}`, { limit: 8 });
    }
    if (!base.length) {
      const pool = NODES.filter((n) => n.impact.length >= 2);
      const node = pool[Math.floor(roll * pool.length)];
      return node ? { node, via: node, reason: `turned up from ${STATS.sites} indexed Stanford sites at random` } : null;
    }
    return unexpected(base, roll);
  }, [matches, follows.topics, follows.nodes, roll]);

  const hidden = useMemo(() => hiddenResources(12), []);
  const byNeed = useMemo(() => (need ? NODES.filter((n) => n.impact.some((i) => i.tag === need)).sort((a, b) => a.inbound - b.inbound).slice(0, 12) : []), [need]);

  const submit = (text = draft) => {
    setDraft(text);
    setQuery(text.trim());
    setRoll(Math.random());
  };
  const upcomingCount = upcoming ? `${upcoming.length >= 100 ? "100+" : upcoming.length} upcoming events` : null;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Brand />
          <Text style={styles.lede}>Stanford&apos;s resources, research, communities and events — in one place.</Text>
        </View>

        <View style={styles.stats}>
          {[
            [STATS.pages, "pages read"],
            [STATS.sites, "Stanford sites"],
            [STATS.resources, "programs & resources"],
            [STATS.connections.toLocaleString(), "connections"],
            [STATS.located, "verified office locations"],
            [STATS.venues, "campus venues"],
          ].map(([n, label]) => (
            <View key={label} style={styles.stat}>
              <Text style={[styles.statNum, type.numeric]}>{n}</Text>
              <Text style={styles.statLabel}>{label}</Text>
            </View>
          ))}
          {upcomingCount ? (
            <View style={styles.stat}>
              <Text style={[styles.statNum, type.numeric]}>{upcomingCount.split(" ")[0]}</Text>
              <Text style={styles.statLabel}>upcoming events</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.caption}>
          Indexed {fmtDate(STATS.crawledAt)} from public pages only; robots.txt respected. Categories and topics are auto-derived from page text.
        </Text>

        <View style={styles.askCard}>
          <Text style={styles.askTitle}>What are you looking for?</Text>
          <TextInput
            testID="discover-input"
            value={draft}
            onChangeText={setDraft}
            placeholder="Tell us what you're into, what you need, and when you're free"
            placeholderTextColor={colors.subtle}
            multiline
            style={styles.input}
            onSubmitEditing={() => submit()}
            blurOnSubmit
            returnKeyType="search"
          />
          <View style={styles.askRow}>
            <Pressable accessibilityRole="button" onPress={() => submit()} style={({ pressed }) => [styles.go, pressed && { opacity: 0.8 }]}>
              <Icon name="search" size={16} color={colors.white} />
              <Text style={styles.goText}>Discover</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.examples}>
            {EXAMPLES.map((e) => (
              <Chip key={e} label={e} onPress={() => submit(e)} selected={query === e} />
            ))}
          </ScrollView>
        </View>

        {query ? (
          <View style={styles.section}>
            <Text style={styles.h2}>
              {matches.length ? `${matches.length} matches across Stanford` : "No indexed resources matched"}
            </Text>
            <Text style={styles.sub}>Ranked by your words and needs against each site&apos;s topics and the sentences on its pages.</Text>
            <View style={styles.list}>
              {matches.map((m) => (
                <ResourceCard key={m.node.id} node={m.node} why={m.why} />
              ))}
            </View>

            <Text style={[styles.h2, { marginTop: space.xl }]}>Events that match{avail ? ` · ${avail.label}` : ""}</Text>
            {events === undefined ? (
              <Text style={styles.sub}>Searching campus events…</Text>
            ) : events === null ? (
              <Text style={styles.sub}>Sign in to search campus events.</Text>
            ) : shownEvents.length ? (
              <View style={styles.list}>
                {avail && !events.some(avail.test) ? <Text style={styles.sub}>None at {avail.label}; showing other times.</Text> : null}
                {shownEvents.map((e) => (
                  <EventCard key={e._id} event={e} />
                ))}
              </View>
            ) : (
              <Text style={styles.sub}>No upcoming events mention “{terms}”.</Text>
            )}
          </View>
        ) : null}

        {surprise ? (
          <View style={styles.surprise}>
            <View style={styles.surpriseHead}>
              <Icon name="sparkles" size={16} color={colors.gold} />
              <Text style={styles.surpriseKicker}>Discover something unexpected</Text>
              <Pressable accessibilityRole="button" onPress={() => setRoll(Math.random())} style={styles.reroll}>
                <Icon name="refresh" size={14} color={colors.gold} />
                <Text style={styles.rerollText}>Another</Text>
              </Pressable>
            </View>
            <Text style={styles.surpriseBody}>
              You might not have looked for this: <Text style={styles.surpriseName}>{surprise.node.name}</Text>. It {surprise.reason}.
            </Text>
            <CategoryDot id={surprise.node.category} />
            {surprise.node.description ? (
              <Text style={styles.desc} numberOfLines={3}>
                {surprise.node.description}
              </Text>
            ) : null}
            <NodeActions node={surprise.node} />
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.h2}>Hidden resources</Text>
          <Text style={styles.sub}>Valuable, and easy to miss: few other Stanford pages link to these.</Text>
          <View style={styles.grid}>
            {hidden.map((n) => {
              const top = n.impact[0];
              return (
                <Pressable key={n.id} accessibilityRole="link" onPress={() => openUrl(n.url)} style={({ pressed }) => [styles.hiddenCard, pressed && { opacity: 0.85 }]}>
                  <ImpactPill tag={top.tag} />
                  <Text style={styles.hiddenName} numberOfLines={2}>
                    {n.name}
                  </Text>
                  <Text style={styles.quote} numberOfLines={4}>
                    “{top.evidence}”
                  </Text>
                  <Text style={styles.metaSmall}>
                    {n.host} · linked from {n.inbound} indexed {n.inbound === 1 ? "site" : "sites"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.h2}>Browse by need</Text>
          <View style={styles.chips}>
            {INDEX.impactTags.map((t) => (
              <Chip key={t.id} label={t.label} selected={need === t.id} color={colors.green} onPress={() => setNeed(need === t.id ? null : t.id)} />
            ))}
          </View>
          {need ? (
            <View style={styles.list}>
              {byNeed.map((n) => (
                <ResourceCard key={n.id} node={n} why={[`“${n.impact.find((i) => i.tag === need)!.evidence.slice(0, 180)}”`]} />
              ))}
            </View>
          ) : null}
        </View>

        <Pressable accessibilityRole="link" onPress={() => router.push("/feed")} style={styles.linkRow}>
          <Icon name="calendar" size={16} color={colors.brand} />
          <Text style={styles.link}>Ask about events (“free food tonight near Gates”)</Text>
          <Icon name="chevron-right" size={16} color={colors.brand} />
        </Pressable>

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            <Text style={styles.footerStrong}>Working now: </Text>
            recommendations with reasons, unified search over {STATS.sites + STATS.resources} indexed resources and campus events, hidden resources, follows and
            deadlines from page text.
          </Text>
          <Text style={styles.footerText}>
            <Text style={styles.footerStrong}>Coming later: </Text>
            continuous monitoring of new postings, deadline alerts, and a full crawl of Stanford sites (today: {STATS.sites} sites, {STATS.pages} pages).
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: layout.screenPadding, paddingBottom: 48, gap: space.md },
  header: { gap: space.xs },
  lede: { ...type.screenTitle, color: colors.ink, marginTop: space.sm },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
  stat: { backgroundColor: colors.surface, borderRadius: radius.sm, paddingVertical: space.sm, paddingHorizontal: space.md, minWidth: 96, ...shadow.plate },
  statNum: { fontSize: 20, lineHeight: 24, fontWeight: "600", color: colors.brand },
  statLabel: { ...type.tag, color: colors.muted },
  caption: { ...type.tag, color: colors.subtle },
  askCard: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: space.md, marginTop: space.sm, ...shadow.card },
  askTitle: { ...type.cardTitle, color: colors.ink },
  input: {
    ...type.body,
    color: colors.ink,
    minHeight: 72,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.input,
    padding: space.md,
    backgroundColor: colors.bg,
    textAlignVertical: "top",
  },
  askRow: { flexDirection: "row", justifyContent: "flex-end" },
  go: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.brand, paddingHorizontal: space.lg, height: 40, borderRadius: radius.button },
  goText: { ...type.label, color: colors.white },
  examples: { gap: space.sm },
  section: { gap: space.sm, marginTop: space.lg },
  h2: { ...type.detailTitle, fontSize: 19, color: colors.ink },
  sub: { ...type.meta, color: colors.muted },
  list: { gap: space.md, marginTop: space.sm },
  surprise: {
    marginTop: space.lg,
    backgroundColor: colors.goldSoft,
    borderRadius: radius.card,
    padding: space.lg,
    gap: space.sm,
    borderWidth: 1,
    borderColor: "rgba(168,106,0,0.25)",
  },
  surpriseHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  surpriseKicker: { ...type.label, color: colors.gold, flex: 1, textTransform: "uppercase", letterSpacing: 0.5 },
  reroll: { flexDirection: "row", alignItems: "center", gap: 4, padding: 4 },
  rerollText: { ...type.tag, color: colors.gold, fontWeight: "600" },
  surpriseBody: { ...type.body, color: colors.ink },
  surpriseName: { fontWeight: "600" },
  desc: { ...type.meta, color: colors.muted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.md, marginTop: space.sm },
  hiddenCard: {
    flexGrow: 1,
    flexBasis: 260,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: space.lg,
    gap: space.sm,
    alignItems: "flex-start",
    ...shadow.card,
  },
  hiddenName: { ...type.cardTitle, color: colors.ink },
  quote: { ...type.meta, color: colors.ink, fontStyle: "italic" },
  metaSmall: { ...type.tag, color: colors.subtle },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  linkRow: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.xl, paddingVertical: space.md },
  link: { ...type.bodyStrong, color: colors.brand, flex: 1 },
  footer: { gap: space.xs, borderTopWidth: 0.5, borderTopColor: colors.line, paddingTop: space.lg, marginTop: space.md },
  footerText: { ...type.tag, color: colors.muted },
  footerStrong: { fontWeight: "600", color: colors.ink },
});
