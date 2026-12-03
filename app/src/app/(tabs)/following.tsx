import { useQuery } from "convex/react";
import { router } from "expo-router";
import { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { CategoryDot, ImpactPill, NodeActions, SmallAction, openUrl } from "@/components/discover/resource-card";
import { Icon } from "@/components/icon";
import { Chip, Screen } from "@/components/ui";
import { colors, layout, radius, shadow, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { addToCalendar } from "@/lib/calendar";
import { useFollows } from "@/lib/follows";
import { shortWhen } from "@/lib/format";
import { INDEX, NODES, NODE_BY_ID, recommend, type Deadline, type Node } from "@/lib/stanford-index";

const today = new Date().toISOString().slice(0, 10);
const localDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const fmtDay = (iso: string) => localDay(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const daysUntil = (iso: string) => Math.round((localDay(iso).getTime() - localDay(today).getTime()) / 86400000);

function addDeadline(node: Node, d: Deadline) {
  const start = localDay(d.date).getTime();
  addToCalendar({
    title: `Deadline: ${node.name}`,
    startTime: start,
    endTime: start + 86400000,
    allDay: true,
    timezone: "America/Los_Angeles",
    isOnline: true,
    url: d.url,
    description: `“${d.text}”${d.yearStated ? "" : "\n(Year assumed: the page gave only month and day.)"}`,
  }).catch(() => {});
}

function DeadlineRow({ node, d, showName }: { node: Node; d: Deadline; showName?: boolean }) {
  const n = daysUntil(d.date);
  return (
    <View style={styles.deadline}>
      <View style={styles.dateTile}>
        <Text style={styles.dateMonth}>{localDay(d.date).toLocaleDateString(undefined, { month: "short" }).toUpperCase()}</Text>
        <Text style={[styles.dateDay, type.numeric]}>{localDay(d.date).getDate()}</Text>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        {showName ? <Text style={styles.dlName}>{node.name}</Text> : null}
        <Text style={styles.dlMeta}>
          {fmtDay(d.date)} · {n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`}
          {d.yearStated ? "" : " · date from the page; year assumed"}
        </Text>
        <Text style={styles.quote} numberOfLines={3}>
          “{d.text}”
        </Text>
        <View style={styles.row}>
          <SmallAction icon="calendar" label="Add to calendar" onPress={() => addDeadline(node, d)} />
          <SmallAction icon="external-link" label="Source" onPress={() => openUrl(d.url)} />
        </View>
      </View>
    </View>
  );
}

/** Upcoming campus events matching a phrase (existing full-text event search). */
function MatchingEvents({ search, label }: { search: string; label?: string }) {
  const events = useQuery(api.events.feed, search ? { filter: { when: "upcoming", search } } : "skip");
  if (!events?.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.miniHead}>{label ?? "Upcoming events"}</Text>
      {events.slice(0, 3).map((e) => (
        <Pressable
          key={e._id}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: "/event/[id]", params: { id: e._id } })}
          style={({ pressed }) => [styles.evRow, pressed && { opacity: 0.7 }]}
        >
          <Icon name="calendar" size={14} color={colors.brand} />
          <Text style={styles.evTitle} numberOfLines={1}>
            {e.title}
          </Text>
          <Text style={styles.evWhen}>{shortWhen(e)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function FollowedCard({ node }: { node: Node }) {
  const upcoming = (node.deadlines ?? []).filter((d) => d.date >= today);
  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <CategoryDot id={node.category} />
        <Text style={styles.host}>{node.host}</Text>
      </View>
      <Text style={styles.title}>{node.name}</Text>
      {upcoming.length ? (
        upcoming.map((d) => <DeadlineRow key={d.date} node={node} d={d} />)
      ) : (
        <Text style={styles.muted}>No dated deadlines found on its indexed pages.</Text>
      )}
      <MatchingEvents search={node.topics[0] ?? node.name} label={`Events about “${node.topics[0] ?? node.name}”`} />
      <NodeActions node={node} />
    </View>
  );
}

function shortSearch(s: string) {
  return s.split(/\s+/).slice(0, 4).join(" ");
}

export default function Following() {
  const follows = useFollows();
  const followed = follows.nodes.map((id) => NODE_BY_ID.get(id)).filter((n): n is Node => !!n);

  const allDeadlines = useMemo(
    () =>
      NODES.flatMap((n) => (n.deadlines ?? []).filter((d) => d.date >= today).map((d) => ({ node: n, d })))
        .sort((a, b) => a.d.date.localeCompare(b.d.date))
        .slice(0, 24),
    [],
  );

  const communities = useMemo(() => {
    const all = NODES.filter((n) => n.category === "community" && n.kind === "site");
    const interest = [...follows.topics, ...followed.flatMap((n) => n.topics.slice(0, 3))].join(" ");
    if (!interest) return all.sort((a, b) => Number(!!b.place) - Number(!!a.place)).slice(0, 8);
    const ranked = recommend(interest, { limit: 40 })
      .map((m) => m.node)
      .filter((n) => n.category === "community");
    return (ranked.length ? ranked : all).slice(0, 8);
  }, [follows.topics, followed]);

  const suggestions = INDEX.words.slice(0, 6).map((w) => w.text);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.screenTitle}>Following</Text>
        <Text style={styles.lede}>Deadlines, events and communities from the parts of Stanford you follow.</Text>

        <View style={styles.row}>
          <Pressable accessibilityRole="link" onPress={() => router.push("/saved")} style={styles.quick}>
            <Icon name="bookmark" size={16} color={colors.brand} />
            <Text style={styles.quickText}>Saved events</Text>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => router.push("/friends")} style={styles.quick}>
            <Icon name="users" size={16} color={colors.brand} />
            <Text style={styles.quickText}>Friends going</Text>
          </Pressable>
        </View>

        {followed.length || follows.topics.length ? (
          <View style={styles.section}>
            <Text style={styles.h2}>You follow</Text>
            {follows.topics.length ? (
              <View style={styles.chips}>
                {follows.topics.map((t) => (
                  <Chip key={t} label={`${t}  ×`} selected color={colors.green} onPress={() => follows.toggleTopic(t)} />
                ))}
              </View>
            ) : null}
            {follows.topics.map((t) => (
              <MatchingEvents key={t} search={shortSearch(t)} label={`Events about “${t}”`} />
            ))}
            <View style={styles.list}>
              {followed.map((n) => (
                <FollowedCard key={n.id} node={n} />
              ))}
            </View>
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Nothing followed yet</Text>
            <Text style={styles.muted}>Follow resources from Discover or Explore, or start with a topic from Stanford&apos;s indexed sites:</Text>
            <View style={styles.chips}>
              {suggestions.map((t) => (
                <Chip key={t} label={t} onPress={() => follows.toggleTopic(t)} />
              ))}
            </View>
            <Pressable accessibilityRole="link" onPress={() => router.push("/discover" as never)} style={styles.quick}>
              <Icon name="compass" size={16} color={colors.brand} />
              <Text style={styles.quickText}>Go to Discover</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.h2}>Upcoming deadlines across Stanford</Text>
          <Text style={styles.sub}>
            Sentences with “deadline”, “due” or “apply by” and a date, read from {INDEX.crawl.pages} indexed pages. Always confirm on the source page.
          </Text>
          <View style={styles.list}>
            {allDeadlines.map(({ node, d }) => (
              <View key={`${node.id}-${d.date}`} style={styles.card}>
                <DeadlineRow node={node} d={d} showName />
                <View style={styles.row}>
                  <SmallAction
                    icon={follows.isFollowing(node.id) ? "check" : "plus"}
                    label={follows.isFollowing(node.id) ? "Following" : `Follow ${node.name.length > 28 ? "" : node.name}`.trim()}
                    active={follows.isFollowing(node.id)}
                    onPress={() => follows.toggle(node.id)}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.h2}>Communities for you</Text>
          <Text style={styles.sub}>Walking into a new community is easier when you know where it is and when something is happening.</Text>
          <View style={styles.list}>
            {communities.map((n) => (
              <View key={n.id} style={styles.card}>
                <Text style={styles.title}>{n.name}</Text>
                {n.description ? (
                  <Text style={styles.muted} numberOfLines={2}>
                    {n.description}
                  </Text>
                ) : null}
                {n.place ? (
                  <Text style={styles.place}>
                    <Icon name="map-pin" size={12} color={colors.green} /> {n.place.name} (verified from its site)
                  </Text>
                ) : null}
                {n.impact.length ? (
                  <View style={styles.chips}>
                    {n.impact.slice(0, 4).map((i) => (
                      <ImpactPill key={i.tag} tag={i.tag} />
                    ))}
                  </View>
                ) : null}
                <MatchingEvents search={shortSearch(n.name)} label="Next events" />
                <NodeActions node={n} />
              </View>
            ))}
          </View>
        </View>

        <Text style={styles.footer}>
          Following is saved on this device. Coming later: automatic monitoring for newly posted opportunities and deadline reminders.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: layout.screenPadding, paddingBottom: 48, gap: space.md },
  screenTitle: { ...type.screenTitle, color: colors.ink },
  lede: { ...type.meta, color: colors.muted },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm },
  quick: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: space.md,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
    alignSelf: "flex-start",
  },
  quickText: { ...type.label, color: colors.brand },
  section: { gap: space.sm, marginTop: space.lg },
  h2: { ...type.detailTitle, fontSize: 19, color: colors.ink },
  sub: { ...type.meta, color: colors.muted },
  list: { gap: space.md, marginTop: space.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: space.sm, ...shadow.card },
  host: { ...type.tag, color: colors.subtle },
  title: { ...type.cardTitle, color: colors.ink, fontSize: 16 },
  muted: { ...type.meta, color: colors.muted },
  place: { ...type.tag, color: colors.green, fontWeight: "500" },
  deadline: { flexDirection: "row", gap: space.md, alignItems: "flex-start" },
  dateTile: { width: 52, borderRadius: radius.sm, backgroundColor: colors.brandSoft, alignItems: "center", paddingVertical: 6 },
  dateMonth: { ...type.tag, color: colors.brand, fontWeight: "600" },
  dateDay: { fontSize: 20, lineHeight: 24, fontWeight: "600", color: colors.ink },
  dlName: { ...type.cardTitle, color: colors.ink },
  dlMeta: { ...type.tag, color: colors.muted },
  quote: { ...type.meta, color: colors.ink, fontStyle: "italic" },
  miniHead: { ...type.tag, color: colors.muted, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 4 },
  evRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  evTitle: { ...type.meta, color: colors.ink, flex: 1 },
  evWhen: { ...type.tag, color: colors.muted },
  empty: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.xl, gap: space.md, ...shadow.card },
  emptyTitle: { ...type.cardTitle, color: colors.ink },
  footer: { ...type.tag, color: colors.subtle, marginTop: space.xl },
});
