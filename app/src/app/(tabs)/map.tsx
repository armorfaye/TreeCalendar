import { useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CampusMap } from "@/components/campus-map";
import { FILTERS, LEGEND, LOCATED_NODES, PinDetail, buildPins, isHappeningNow, mapStyles, useNow, type MapEvent } from "@/components/map-pins";
import { Chip } from "@/components/ui";
import { colors, layout, radius, shadow, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { INDEX } from "@/lib/stanford-index";

const FOOTNOTE =
  "Pins appear only where we know the building: event listings with lat/lng, events whose venue names a building in Stanford’s venue catalog, and offices whose own website states their building. Online events and unrecognized venues stay off the map.";

const RANGES = [
  { id: "week", label: "This week", hours: 24 * 7 },
  { id: "all", label: "All upcoming", hours: 24 * 365 },
] as const;

export default function MapScreen() {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [now, setNow] = useState(false);
  const [filters, setFilters] = useState<string[]>([]);
  const [show, setShow] = useState({ events: true, resources: true });
  const [selected, setSelected] = useState<string | null>(null);
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("all");
  const clock = useNow();

  const raw = useQuery(api.map.pins, { hours: RANGES.find((r) => r.id === range)!.hours });
  const events = useMemo(() => (raw ?? []) as MapEvent[], [raw]);

  const { visibleEvents, visibleNodes } = useMemo(() => {
    const active = FILTERS.filter((f) => filters.includes(f.id));
    let ev = now ? events.filter((e) => isHappeningNow(e, clock)) : events;
    let nodes = now ? [] : LOCATED_NODES;
    if (active.length) {
      ev = ev.filter((e) => active.some((f) => f.event(e)));
      nodes = nodes.filter((n) => active.some((f) => f.resource(n)));
    }
    return { visibleEvents: show.events ? ev : [], visibleNodes: show.resources ? nodes : [] };
  }, [events, filters, now, show, clock]);

  const pins = useMemo(() => buildPins(visibleEvents, visibleNodes), [visibleEvents, visibleNodes]);
  const allPins = useMemo(() => buildPins(events, LOCATED_NODES), [events]);
  const pin = selected ? (pins.find((p) => p.key === selected) ?? allPins.find((p) => p.key === selected)) : undefined;
  const nowCount = useMemo(() => events.filter((e) => isHappeningNow(e, clock)).length, [events, clock]);

  const toggle = (id: string) => setFilters((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));

  const legend = (
    <View style={styles.legend}>
      <Text style={styles.legendHead}>Resources ◆ ({visibleNodes.length})</Text>
      <View style={styles.legendWrap}>
        {LEGEND.resources(visibleNodes).map((c) => (
          <View key={c.id} style={mapStyles.legendRow}>
            <View style={[mapStyles.legendDot, { backgroundColor: c.color, borderRadius: 2 }]} />
            <Text style={mapStyles.legendText}>
              {c.label} {c.count}
            </Text>
          </View>
        ))}
      </View>
      <Text style={styles.legendHead}>Events ● ({visibleEvents.length})</Text>
      <View style={styles.legendWrap}>
        {LEGEND.events(visibleEvents).map((c) => (
          <View key={c.id} style={mapStyles.legendRow}>
            <View style={[mapStyles.legendDot, { backgroundColor: c.color }]} />
            <Text style={mapStyles.legendText}>
              {c.label} {c.count}
            </Text>
          </View>
        ))}
      </View>
      <Text style={styles.footnote}>{FOOTNOTE}</Text>
    </View>
  );

  const detail = pin ? <PinDetail pin={pin} events={events} onClose={() => setSelected(null)} onSelect={setSelected} /> : null;

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Map</Text>
          <Text style={styles.sub}>
            {raw === undefined ? "Loading events…" : `${events.length} upcoming events on the map`} · {LOCATED_NODES.length} offices placed from their own websites ·{" "}
            {INDEX.places.length} campus venues indexed
          </Text>
        </View>
        {raw === undefined ? <ActivityIndicator color={colors.brand} /> : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={{ flexGrow: 0 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: now }}
          onPress={() => setNow((v) => !v)}
          style={({ pressed }) => [styles.nowChip, now && styles.nowChipOn, pressed && { opacity: 0.7 }]}
        >
          <View style={[styles.pulse, now && { backgroundColor: colors.white }]} />
          <Text style={[styles.nowText, now && { color: colors.white }]}>Happening now · {nowCount}</Text>
        </Pressable>
        <View style={styles.divider} />
        {RANGES.map((r) => (
          <Chip key={r.id} label={r.label} selected={range === r.id} color={colors.ink} onPress={() => setRange(r.id)} />
        ))}
        <View style={styles.divider} />
        {FILTERS.map((f) => (
          <Chip key={f.id} label={f.label} selected={filters.includes(f.id)} onPress={() => toggle(f.id)} />
        ))}
        <View style={styles.divider} />
        <Chip label="Events" selected={show.events} color={colors.ink} onPress={() => setShow((s) => ({ ...s, events: !s.events }))} />
        <Chip label="Resources" selected={show.resources} color={colors.green} onPress={() => setShow((s) => ({ ...s, resources: !s.resources }))} />
      </ScrollView>

      <View style={[styles.body, wide && { flexDirection: "row" }]}>
        <View style={styles.mapWrap}>
          <CampusMap pins={pins} selectedKey={selected} onSelect={setSelected} />
          {!wide && pin ? <View style={styles.sheet}>{detail}</View> : null}
        </View>
        {wide ? <View style={styles.side}>{detail ?? <ScrollView>{legend}</ScrollView>}</View> : null}
      </View>
      {!wide && !pin ? <View style={styles.narrowLegend}>{legend}</View> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: layout.screenPadding, paddingTop: space.sm, gap: space.md },
  title: { ...type.screenTitle, color: colors.ink },
  sub: { ...type.meta, color: colors.muted, marginTop: 2, ...type.numeric },
  chips: { paddingHorizontal: layout.screenPadding, paddingVertical: space.md, gap: space.sm, alignItems: "center" },
  divider: { width: 1, height: 20, backgroundColor: colors.line, marginHorizontal: 2 },
  nowChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: layout.filterChipHeight,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.brand,
    backgroundColor: colors.brandSoft,
  },
  nowChipOn: { backgroundColor: colors.brand },
  pulse: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand },
  nowText: { ...type.label, color: colors.brand, ...type.numeric },
  body: { flex: 1, borderTopWidth: 0.5, borderTopColor: colors.line },
  mapWrap: { flex: 1, position: "relative", overflow: "hidden" },
  side: { width: 380, borderLeftWidth: 0.5, borderLeftColor: colors.line, backgroundColor: colors.surface },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "60%",
    minHeight: 240,
    zIndex: 1000,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: "hidden",
    ...shadow.card,
  },
  narrowLegend: { maxHeight: 170, borderTopWidth: 0.5, borderTopColor: colors.line, backgroundColor: colors.surface },
  legend: { padding: space.lg, gap: space.sm },
  legendHead: { ...type.label, color: colors.ink },
  legendWrap: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  footnote: { ...type.tag, color: colors.subtle, marginTop: space.sm },
});
