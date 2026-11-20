import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/icon";
import { CATEGORY_COLORS, colors, layout, radius, shadow, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { CATEGORIES } from "@/convex/lib/categories";
import { friendsLine, shortWhen } from "@/lib/format";

export type EventCardData = NonNullable<FunctionReturnType<typeof api.events.feed>>[number];

const CATEGORY = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const THUMB = 64;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** Photo when the source has one, otherwise a tear-off calendar date tinted by category. */
function Thumb({ event }: { event: EventCardData }) {
  if (event.imageUrl) return <Image source={{ uri: event.imageUrl }} style={styles.thumb} contentFit="cover" transition={150} />;
  const color = CATEGORY_COLORS[event.category];
  const d = new Date(event.startTime);
  return (
    <View style={[styles.thumb, styles.tile, { backgroundColor: `${color}14` }]}>
      <Text style={[styles.tileMonth, { color }]}>{MONTHS[d.getMonth()]}</Text>
      <Text style={[styles.tileDay, type.numeric]}>{d.getDate()}</Text>
    </View>
  );
}

export function EventCard({ event }: { event: EventCardData }) {
  const toggleSave = useMutation(api.saves.toggle);
  const place = event.isOnline ? "Online" : event.venue?.split(/[.:]\s/)[0];
  // The card and the bookmark are sibling buttons: a button inside a button is invalid HTML on web.
  return (
    <View style={styles.card}>
      <Pressable
        testID={`event-${event._id}`}
        accessibilityRole="button"
        onPress={() => router.push({ pathname: "/event/[id]", params: { id: event._id } })}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.7 }]}
      >
        <Thumb event={event} />
        <View style={styles.body}>
          <View style={styles.topRow}>
            <Text style={[styles.when, type.numeric]} numberOfLines={1}>
              {shortWhen(event)}
            </Text>
            {event.freeFood ? <Text style={styles.food}>Free food</Text> : null}
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {event.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {place ?? event.organizer ?? CATEGORY[event.category].label}
          </Text>
          {event.friendsGoing.length > 0 ? (
            <View style={styles.friends}>
              <Icon name="users" size={13} color={colors.green} />
              <Text style={styles.friendsText} numberOfLines={1}>
                {friendsLine(event.friendsGoing)}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        testID={`save-${event._id}`}
        accessibilityRole="button"
        accessibilityLabel={event.saved ? "Unsave" : "Save"}
        hitSlop={8}
        onPress={() => toggleSave({ eventId: event._id })}
        style={({ pressed }) => [styles.save, pressed && { opacity: 0.5 }]}
      >
        <Icon name={event.saved ? "bookmark-filled" : "bookmark"} size={20} color={event.saved ? colors.brand : colors.subtle} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    marginBottom: layout.cardGap,
    ...shadow.card,
  },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm, backgroundColor: colors.secondary },
  tile: { alignItems: "center", justifyContent: "center" },
  tileMonth: { ...type.tag, fontWeight: "700", letterSpacing: 0.8 },
  tileDay: { fontSize: 24, lineHeight: 28, fontWeight: "600", color: colors.ink },
  body: { flex: 1, minWidth: 0, gap: 2 },
  topRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  when: { ...type.label, color: colors.brand, flexShrink: 1 },
  food: {
    ...type.tag,
    color: colors.gold,
    backgroundColor: colors.goldSoft,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.tag,
    overflow: "hidden",
  },
  title: { ...type.cardTitle, color: colors.ink },
  meta: { ...type.meta, color: colors.muted },
  friends: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  friendsText: { ...type.tag, color: colors.green, flexShrink: 1 },
  save: { alignSelf: "stretch", justifyContent: "center", paddingHorizontal: space.md },
});
