import { useMutation, useQuery } from "convex/react";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { colors, radius, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { HOSTS, THEMES } from "@/convex/lib/calendars";
import { hostColor, themeColor, tint, type CalendarPrefs } from "@/lib/calendar-prefs";
import { addToCalendar } from "@/lib/calendar";
import { friendsLine, longWhen } from "@/lib/format";

import { CorrectionForm } from "./correction-form";
import type { CalEvent } from "./types";

type Props = { event: CalEvent | null; prefs: CalendarPrefs; compact: boolean; onClose: () => void };

/** Click an event: photo, every calendar it's on, the basics, and actions. */
export function EventPeek({ event, prefs, compact, onClose }: Props) {
  return (
    <Modal visible={!!event} transparent animationType={compact ? "slide" : "fade"} onRequestClose={onClose}>
      <Pressable style={[styles.scrim, compact ? styles.scrimSheet : styles.scrimCenter]} onPress={onClose} accessibilityLabel="Close">
        {event ? (
          <Pressable style={[styles.card, compact ? styles.sheet : styles.popover]} onPress={() => {}}>
            <Body key={event._id} event={event} prefs={prefs} onClose={onClose} />
          </Pressable>
        ) : null}
      </Pressable>
    </Modal>
  );
}

function Body({ event, prefs, onClose }: { event: CalEvent; prefs: CalendarPrefs; onClose: () => void }) {
  const full = useQuery(api.events.get, { id: event._id });
  const toggleSave = useMutation(api.saves.toggle);
  const [mode, setMode] = useState<"view" | "correct" | "thanks">("view");
  const [added, setAdded] = useState(false);
  const saved = full?.saved ?? event.saved;
  const [day, time] = longWhen(event);
  const place = event.isOnline ? "Online" : [event.venue, full?.address].filter(Boolean).join(", ");
  const host = HOSTS.find((h) => h.id === event.host)!;

  return (
    <ScrollView bounces={false} contentContainerStyle={{ paddingBottom: space.lg }}>
      {event.imageUrl && mode === "view" ? <Image source={{ uri: event.imageUrl }} style={styles.hero} contentFit="cover" transition={120} /> : null}
      <Pressable accessibilityLabel="Close" onPress={onClose} hitSlop={8} style={styles.close}>
        <Icon name="x" size={18} color={colors.ink} />
      </Pressable>

      <View style={styles.inner}>
        {mode === "correct" ? (
          <CorrectionForm eventId={event._id} themes={event.themes} onCancel={() => setMode("view")} onDone={() => setMode("thanks")} />
        ) : (
          <>
            <View style={styles.tags}>
              <Tag label={host.label} color={hostColor(prefs, host.id)} />
              {event.themes.map((t) => (
                <Tag key={t} label={THEMES.find((x) => x.id === t)!.label} color={themeColor(prefs, t)} />
              ))}
              {event.freeFood ? <Tag label="Free food" color={colors.gold} /> : null}
            </View>
            <Text style={styles.title}>{event.title}</Text>
            {event.organizer ? <Text style={styles.organizer}>{event.organizer}</Text> : null}

            <View style={styles.facts}>
              <Fact icon="calendar" main={day} sub={time} />
              {place ? <Fact icon="map-pin" main={place} /> : null}
              {event.friendsGoing.length ? <Fact icon="users" main={friendsLine(event.friendsGoing)} tone={colors.green} /> : null}
            </View>

            {full?.description ? (
              <Text style={styles.description} numberOfLines={5}>
                {full.description}
              </Text>
            ) : null}

            <View style={styles.actions}>
              <Button
                label={saved ? "Saved" : "Save"}
                variant={saved ? "outline" : "primary"}
                icon={<Icon name={saved ? "bookmark-filled" : "bookmark"} size={16} color={saved ? colors.brand : colors.white} />}
                onPress={() => toggleSave({ eventId: event._id })}
                style={{ flex: 1 }}
              />
              <Button
                label={added ? "Added" : "Add to calendar"}
                variant="outline"
                disabled={!full}
                icon={<Icon name={added ? "check" : "calendar"} size={16} color={colors.brand} />}
                onPress={async () => full && setAdded(await addToCalendar(full).catch(() => false))}
                style={{ flex: 1 }}
              />
            </View>
            <View style={styles.links}>
              <Pressable
                accessibilityRole="link"
                onPress={() => {
                  onClose();
                  router.push({ pathname: "/event/[id]", params: { id: event._id } });
                }}
              >
                <Text style={styles.link}>Full details</Text>
              </Pressable>
              {mode === "thanks" ? (
                <Text style={styles.thanks}>Correction sent. We’ll check it against the source.</Text>
              ) : (
                <Pressable accessibilityRole="button" onPress={() => setMode("correct")}>
                  <Text style={styles.linkMuted}>Suggest a correction</Text>
                </Pressable>
              )}
            </View>
          </>
        )}
      </View>
    </ScrollView>
  );
}

function Tag({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: tint(color, 0.13) }]}>
      <View style={[styles.tagDot, { backgroundColor: color }]} />
      <Text style={[styles.tagText, { color }]}>{label}</Text>
    </View>
  );
}

function Fact({ icon, main, sub, tone }: { icon: "calendar" | "map-pin" | "users"; main: string; sub?: string; tone?: string }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={18} color={tone ?? colors.muted} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.factMain, tone ? { color: tone } : null]}>{main}</Text>
        {sub ? <Text style={styles.factSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(20, 16, 16, 0.32)" },
  scrimCenter: { alignItems: "center", justifyContent: "center", padding: space.xxl },
  scrimSheet: { justifyContent: "flex-end" },
  card: { backgroundColor: colors.surface, overflow: "hidden" },
  popover: { width: "100%", maxWidth: 460, maxHeight: "88%", borderRadius: radius.lg },
  sheet: { maxHeight: "90%", borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  hero: { width: "100%", aspectRatio: 16 / 9, backgroundColor: colors.secondary },
  close: { position: "absolute", top: 10, right: 10, width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.92)", alignItems: "center", justifyContent: "center", zIndex: 2 },
  inner: { padding: space.xl, gap: space.md },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingRight: 36 },
  tag: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, height: 24, borderRadius: radius.pill },
  tagDot: { width: 7, height: 7, borderRadius: 4 },
  tagText: { ...type.tag, fontWeight: "600" },
  title: { ...type.detailTitle, color: colors.ink },
  organizer: { ...type.meta, color: colors.muted, marginTop: -6 },
  facts: { gap: space.sm },
  fact: { flexDirection: "row", gap: space.md, alignItems: "flex-start" },
  factMain: { ...type.bodyStrong, color: colors.ink },
  factSub: { ...type.meta, color: colors.muted },
  description: { ...type.body, color: colors.muted },
  actions: { flexDirection: "row", gap: space.sm },
  links: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.md },
  link: { ...type.label, color: colors.brand },
  linkMuted: { ...type.label, color: colors.muted, textDecorationLine: "underline" },
  thanks: { ...type.meta, color: colors.green, flexShrink: 1, textAlign: "right" },
});
