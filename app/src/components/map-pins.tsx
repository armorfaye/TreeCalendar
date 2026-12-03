/**
 * Shared model for the campus map (web Leaflet map and the native list fallback):
 * pins built only from verified coordinates, the filter chips, and the detail panel.
 */
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/icon";
import { CATEGORY_COLORS, colors, radius, space, type } from "@/constants/theme";
import { CATEGORIES, type Category } from "@/convex/lib/categories";
import { shortWhen } from "@/lib/format";
import { CATEGORY_BY_ID, IMPACT_LABEL, NODES, categoryColor, type Node } from "@/lib/stanford-index";

export type MapEvent = {
  _id: string;
  title: string;
  startTime: number;
  endTime: number | null;
  allDay: boolean;
  venue: string | null;
  lat: number;
  lng: number;
  /** The catalog building the venue text matched, when the source itself gave no coordinates. */
  placedAt?: string | null;
  category: Category;
  freeFood: boolean;
  tags: string[];
  url: string;
  organizer: string | null;
};

export type Pin =
  | { key: string; kind: "resource"; lat: number; lng: number; color: string; label: string; node: Node }
  | { key: string; kind: "event"; lat: number; lng: number; color: string; label: string; event: MapEvent };

const HOUR = 3_600_000;
export const endOf = (e: MapEvent) => e.endTime ?? e.startTime + 2 * HOUR;
/** On now, or starting within the next two hours. */
export const isHappeningNow = (e: MapEvent, now = Date.now()) => e.startTime <= now + 2 * HOUR && endOf(e) >= now;

/** Current time, refreshed every minute (keeps render pure). */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export const LOCATED_NODES = NODES.filter((n) => n.place);

/** Pins with the same coordinates are nudged apart a few metres so each stays clickable. */
export function buildPins(events: MapEvent[], nodes: Node[]): Pin[] {
  const pins: Pin[] = [
    ...nodes.map((n): Pin => ({ key: `r:${n.id}`, kind: "resource", lat: n.place!.lat, lng: n.place!.lng, color: categoryColor(n.category), label: n.name, node: n })),
    ...events.map((e): Pin => ({ key: `e:${e._id}`, kind: "event", lat: e.lat, lng: e.lng, color: CATEGORY_COLORS[e.category], label: e.title, event: e })),
  ];
  const seen = new Map<string, number>();
  return pins.map((p) => {
    const k = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
    const i = seen.get(k) ?? 0;
    seen.set(k, i + 1);
    if (!i) return p;
    const a = i * 2.4;
    const r = 0.00004 * Math.sqrt(i);
    return { ...p, lat: p.lat + r * Math.cos(a), lng: p.lng + r * Math.sin(a) };
  });
}

const has = (n: Node, ...tags: string[]) => n.impact.some((i) => tags.includes(i.tag));
const SERVICE = /\b(service|volunteer\w*|civic|community-engaged)\b/i;

export const FILTERS: { id: string; label: string; resource: (n: Node) => boolean; event: (e: MapEvent) => boolean }[] = [
  { id: "research", label: "Research", resource: (n) => n.category === "research", event: (e) => e.category === "talk" && /research|lab|symposium/i.test(e.title) },
  { id: "academic", label: "Academic support", resource: (n) => n.category === "support" || n.category === "academic", event: (e) => e.category === "workshop" },
  { id: "free", label: "Free resources", resource: (n) => has(n, "free", "financial", "fli", "food"), event: (e) => e.freeFood },
  { id: "food", label: "Food", resource: (n) => has(n, "food"), event: (e) => e.freeFood },
  { id: "social", label: "Social events", resource: () => false, event: (e) => e.category === "social" || e.category === "arts" || e.category === "sports" },
  {
    id: "volunteer",
    label: "Volunteering",
    resource: (n) => has(n, "community") || /haas|cardinalservice/.test(n.host),
    event: (e) => e.category === "community" || SERVICE.test(`${e.title} ${e.organizer ?? ""}`),
  },
  { id: "access", label: "Accessibility", resource: (n) => has(n, "accessibility"), event: () => false },
];

export const LEGEND = {
  resources: (nodes: Node[]) =>
    [...CATEGORY_BY_ID.values()]
      .map((c) => ({ id: c.id, label: c.label, color: c.color, count: nodes.filter((n) => n.category === c.id).length }))
      .filter((c) => c.count),
  events: (events: MapEvent[]) =>
    CATEGORIES.map((c) => ({ id: c.id, label: c.label, color: CATEGORY_COLORS[c.id], count: events.filter((e) => e.category === c.id).length })).filter((c) => c.count),
};

/** ~40 m: same building. */
const near = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const dy = (a.lat - b.lat) * 111_000;
  const dx = (a.lng - b.lng) * 111_000 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dx, dy) < 40;
};

function LinkRow({ label, onPress, icon = "external-link" }: { label: string; onPress: () => void; icon?: "external-link" | "chevron-right" | "sparkles" }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
      <Text style={styles.linkText}>{label}</Text>
      <Icon name={icon} size={14} color={colors.brand} />
    </Pressable>
  );
}

const open = (url: string) => WebBrowser.openBrowserAsync(url);

export function PinDetail({ pin, events, onClose, onSelect }: { pin: Pin; events: MapEvent[]; onClose: () => void; onSelect: (key: string) => void }) {
  const here = pin.kind === "resource" ? pin.node.place! : pin.event;
  const nearbyEvents = events.filter((e) => near(e, here) && !(pin.kind === "event" && e._id === pin.event._id)).slice(0, 6);
  const nearbyResources = LOCATED_NODES.filter((n) => near(n.place!, here) && !(pin.kind === "resource" && n.id === pin.node.id));
  const now = useNow();

  return (
    <View style={styles.panel}>
      <View style={styles.panelHead}>
        <View style={[styles.swatch, { backgroundColor: pin.color }]} />
        <Text style={styles.kicker}>
          {pin.kind === "resource" ? (CATEGORY_BY_ID.get(pin.node.category)?.label ?? "Resource") : CATEGORIES.find((c) => c.id === pin.event.category)?.label}
          {pin.kind === "event" && isHappeningNow(pin.event, now) ? "  ·  Happening now" : ""}
        </Text>
        <Pressable accessibilityLabel="Close" onPress={onClose} hitSlop={10} style={styles.close}>
          <Icon name="x" size={18} color={colors.muted} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
        <Text style={styles.name}>{pin.label}</Text>

        {pin.kind === "resource" ? (
          <>
            <Text style={styles.meta}>
              {pin.node.place!.name}
              {pin.node.place!.address ? ` · ${pin.node.place!.address}` : ""}
            </Text>
            {pin.node.description ? <Text style={styles.body}>{pin.node.description}</Text> : null}
            {pin.node.impact.length ? (
              <View style={styles.tags}>
                {pin.node.impact.map((i) => (
                  <Text key={i.tag} style={styles.tag}>
                    {IMPACT_LABEL.get(i.tag) ?? i.tag}
                  </Text>
                ))}
              </View>
            ) : null}
            <View style={styles.verify}>
              <Text style={styles.verifyTitle}>Why this pin is here</Text>
              <Text style={styles.verifyBody}>{pin.node.place!.evidence}</Text>
              <LinkRow label="Source page" onPress={() => open(pin.node.place!.pageUrl)} />
              {pin.node.place!.placeUrl && pin.node.place!.placeUrl !== pin.node.place!.pageUrl ? (
                <LinkRow label="Venue on events.stanford.edu" onPress={() => open(pin.node.place!.placeUrl)} />
              ) : null}
            </View>
            {pin.node.deadlines?.length ? (
              <View style={{ gap: space.xs }}>
                <Text style={styles.section}>Upcoming deadlines</Text>
                {pin.node.deadlines.map((d) => (
                  <Pressable key={d.date + d.url} onPress={() => open(d.url)}>
                    <Text style={styles.body}>
                      <Text style={styles.strong}>{new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</Text>
                      {"  "}
                      {d.text.length > 160 ? `${d.text.slice(0, 160)}…` : d.text}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <LinkRow label="Visit website" onPress={() => open(pin.node.url)} />
            <LinkRow label="Show in Explore" icon="sparkles" onPress={() => router.push({ pathname: "/explore", params: { focus: pin.node.id } })} />
          </>
        ) : (
          <>
            <Text style={styles.meta}>
              {shortWhen({ startTime: pin.event.startTime, endTime: endOf(pin.event), allDay: pin.event.allDay }, now)}
              {pin.event.venue ? ` · ${pin.event.venue}` : ""}
            </Text>
            {pin.event.organizer ? <Text style={styles.body}>Hosted by {pin.event.organizer}</Text> : null}
            {pin.event.freeFood ? <Text style={[styles.tag, { alignSelf: "flex-start" }]}>Free food</Text> : null}
            {pin.event.placedAt ? (
              <View style={styles.verify}>
                <Text style={styles.verifyTitle}>Why this pin is here</Text>
                <Text style={styles.verifyBody}>
                  The listing says “{pin.event.venue}”, which we matched to {pin.event.placedAt} on events.stanford.edu.
                </Text>
              </View>
            ) : null}
            <LinkRow label="Open event" icon="chevron-right" onPress={() => router.push(`/event/${pin.event._id}`)} />
            <LinkRow label="Original listing" onPress={() => open(pin.event.url)} />
          </>
        )}

        {nearbyResources.length ? (
          <View style={{ gap: space.xs }}>
            <Text style={styles.section}>Also in this building</Text>
            {nearbyResources.map((n) => (
              <LinkRow key={n.id} label={n.name} icon="chevron-right" onPress={() => onSelect(`r:${n.id}`)} />
            ))}
          </View>
        ) : null}
        {nearbyEvents.length ? (
          <View style={{ gap: space.xs }}>
            <Text style={styles.section}>Events here</Text>
            {nearbyEvents.map((e) => (
              <Pressable key={e._id} onPress={() => onSelect(`e:${e._id}`)} style={styles.eventRow}>
                <View style={[styles.dot, { backgroundColor: CATEGORY_COLORS[e.category] }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong} numberOfLines={2}>
                    {e.title}
                  </Text>
                  <Text style={styles.meta}>{shortWhen({ startTime: e.startTime, endTime: endOf(e), allDay: e.allDay }, now)}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

export const mapStyles = StyleSheet.create({
  legendRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { ...type.tag, color: colors.muted },
});

const styles = StyleSheet.create({
  panel: { flex: 1, backgroundColor: colors.surface, padding: space.lg, gap: space.sm },
  panelHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  kicker: { ...type.label, color: colors.muted, flex: 1, textTransform: "uppercase", letterSpacing: 0.5, fontSize: 11 },
  close: { padding: 4 },
  name: { ...type.detailTitle, color: colors.ink },
  meta: { ...type.meta, color: colors.muted },
  body: { ...type.body, color: colors.ink },
  strong: { ...type.bodyStrong, color: colors.ink },
  section: { ...type.label, color: colors.muted, textTransform: "uppercase", letterSpacing: 0.5, fontSize: 11, marginTop: space.xs },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { ...type.tag, color: colors.green, backgroundColor: colors.greenSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.tag, overflow: "hidden" },
  verify: { backgroundColor: colors.bg, borderRadius: radius.sm, padding: space.md, gap: 6, borderWidth: 0.5, borderColor: colors.line },
  verifyTitle: { ...type.label, color: colors.ink },
  verifyBody: { ...type.meta, color: colors.muted, fontStyle: "italic" },
  link: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 },
  linkText: { ...type.bodyStrong, color: colors.brand },
  eventRow: { flexDirection: "row", gap: space.sm, alignItems: "flex-start", paddingVertical: 4 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
});
