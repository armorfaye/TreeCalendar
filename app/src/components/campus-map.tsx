/**
 * Native fallback for the campus map: the same verified pins as a list (Leaflet runs on web only).
 */
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { endOf, type Pin } from "@/components/map-pins";
import { colors, layout, radius, space, type } from "@/constants/theme";
import { shortWhen } from "@/lib/format";

export type CampusMapProps = { pins: Pin[]; selectedKey: string | null; onSelect: (key: string | null) => void };

export function CampusMap({ pins, selectedKey, onSelect }: CampusMapProps) {
  return (
    <FlatList
      data={pins}
      keyExtractor={(p) => p.key}
      contentContainerStyle={{ padding: layout.screenPadding, gap: space.sm }}
      ListHeaderComponent={<Text style={styles.note}>The interactive map runs in the web app. Here are the same verified locations as a list.</Text>}
      renderItem={({ item: p }) => (
        <Pressable onPress={() => onSelect(p.key)} style={[styles.row, p.key === selectedKey && { borderColor: colors.brand }]}>
          <View style={[styles.dot, { backgroundColor: p.color }, p.kind === "resource" && { borderRadius: 2 }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={2}>
              {p.label}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {p.kind === "resource"
                ? p.node.place!.name
                : `${shortWhen({ startTime: p.event.startTime, endTime: endOf(p.event), allDay: p.event.allDay })}${p.event.venue ? ` · ${p.event.venue}` : ""}`}
            </Text>
          </View>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  note: { ...type.meta, color: colors.muted, marginBottom: space.sm },
  row: { flexDirection: "row", gap: space.md, alignItems: "center", padding: space.md, backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 0.5, borderColor: colors.line },
  dot: { width: 12, height: 12, borderRadius: 6 },
  title: { ...type.cardTitle, color: colors.ink },
  meta: { ...type.meta, color: colors.muted },
});
