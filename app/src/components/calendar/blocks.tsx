import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/icon";
import { colors, radius, space, type } from "@/constants/theme";
import { tint } from "@/lib/calendar-prefs";
import { clock, isAllDayish } from "@/lib/dates";

import type { CalEvent } from "./types";

/** Small dots for an event's other themes, so an art + wellness event reads as both. */
export function TagDots({ colors: list, size = 6 }: { colors: string[]; size?: number }) {
  if (!list.length) return null;
  return (
    <View style={styles.dots}>
      {list.slice(0, 3).map((c, i) => (
        <View key={i} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c }} />
      ))}
    </View>
  );
}

/** One line in a month cell: a filled bar for all-day, a dot + time for timed events. */
export function MonthChip({ event, onPress }: { event: CalEvent; onPress: () => void }) {
  const allDay = isAllDayish(event);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${allDay ? "all day" : clock(event.startTime)}`}
      onPress={onPress}
      style={({ pressed, hovered }) => [styles.chip, allDay && { backgroundColor: tint(event.color, 0.16) }, (pressed || hovered) && { backgroundColor: tint(event.color, 0.24) }]}
    >
      {allDay ? null : <View style={[styles.chipDot, { backgroundColor: event.color }]} />}
      {allDay ? null : <Text style={[styles.chipTime, type.numeric]}>{clock(event.startTime, true)}</Text>}
      <Text style={[styles.chipTitle, allDay && { color: event.color, fontWeight: "600" }]} numberOfLines={1}>
        {event.title}
      </Text>
      <TagDots colors={event.extra} size={5} />
    </Pressable>
  );
}

/** A block in the hour grid. Tall blocks get the event photo across the top. */
export function TimeBlock({ event, height, onPress }: { event: CalEvent; height: number; onPress: () => void }) {
  const tall = height >= 96;
  const roomy = height >= 40;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${clock(event.startTime)}`}
      onPress={onPress}
      style={({ pressed, hovered }) => [
        styles.block,
        { backgroundColor: tint(event.color, pressed || hovered ? 0.3 : 0.18), borderLeftColor: event.color, height },
      ]}
    >
      {tall && event.imageUrl ? <Image source={{ uri: event.imageUrl }} style={styles.blockImage} contentFit="cover" /> : null}
      <View style={styles.blockBody}>
        <Text style={styles.blockTitle} numberOfLines={roomy ? (tall ? 2 : 1) : 1}>
          {event.title}
        </Text>
        {roomy ? (
          <View style={styles.blockMeta}>
            <Text style={[styles.blockTime, { color: event.color }, type.numeric]} numberOfLines={1}>
              {clock(event.startTime, true)}–{clock(event.endTime, true)}
            </Text>
            <TagDots colors={event.extra} size={5} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** A full-width row for phone day lists and the month view's selected day. */
export function AgendaRow({ event, onPress }: { event: CalEvent; onPress: () => void }) {
  const allDay = isAllDayish(event);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.agenda, pressed && { opacity: 0.7 }]}>
      <View style={[styles.agendaBar, { backgroundColor: event.color }]} />
      <Text style={[styles.agendaTime, type.numeric]}>{allDay ? "All day" : clock(event.startTime)}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.agendaTitle} numberOfLines={2}>
          {event.title}
        </Text>
        <View style={styles.agendaMeta}>
          <Text style={styles.agendaPlace} numberOfLines={1}>
            {event.isOnline ? "Online" : (event.venue?.split(/[.:]\s/)[0] ?? event.organizer ?? "")}
          </Text>
          <TagDots colors={event.extra} />
        </View>
      </View>
      {event.saved ? <Icon name="bookmark-filled" size={16} color={colors.brand} /> : null}
      {event.imageUrl ? <Image source={{ uri: event.imageUrl }} style={styles.agendaThumb} contentFit="cover" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: "row", gap: 2, alignItems: "center" },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, height: 20, paddingHorizontal: 4, borderRadius: 4 },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
  chipTime: { fontSize: 11, lineHeight: 14, color: colors.muted },
  chipTitle: { fontSize: 12, lineHeight: 15, color: colors.ink, flex: 1, fontWeight: "500" },
  block: { borderLeftWidth: 3, borderRadius: 5, overflow: "hidden" },
  blockImage: { width: "100%", height: 40, opacity: 0.92 },
  blockBody: { paddingHorizontal: 5, paddingVertical: 3, gap: 1 },
  blockTitle: { fontSize: 12, lineHeight: 15, fontWeight: "600", color: colors.ink },
  blockMeta: { flexDirection: "row", alignItems: "center", gap: 4 },
  blockTime: { fontSize: 11, lineHeight: 14, fontWeight: "500" },
  agenda: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.sm },
  agendaBar: { width: 4, alignSelf: "stretch", borderRadius: 2 },
  agendaTime: { ...type.label, color: colors.muted, width: 64 },
  agendaTitle: { ...type.cardTitle, color: colors.ink },
  agendaMeta: { flexDirection: "row", alignItems: "center", gap: space.sm },
  agendaPlace: { ...type.meta, color: colors.muted, flexShrink: 1 },
  agendaThumb: { width: 48, height: 48, borderRadius: radius.xs, backgroundColor: colors.secondary },
});
