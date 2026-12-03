import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Empty } from "@/components/ui";
import { colors, space, type } from "@/constants/theme";
import { MONTHS_SHORT, WEEKDAYS_SHORT, bandOf, isAllDayish, occursOn, sameDay, startHourOn } from "@/lib/dates";

import { AgendaRow } from "./blocks";
import type { CalEvent } from "./types";

const ALL_DAY_SHOWN = 3;

type Group = { label: string; items: CalEvent[] };

/**
 * A week as a list: each day split into morning, midday, afternoon and evening, one full-width
 * row per event. Nothing is hidden behind "+N", which the hour grid can't promise on a busy campus day.
 */
export function AgendaList({ days, events, onOpen }: { days: Date[]; events: CalEvent[]; onOpen: (e: CalEvent) => void }) {
  const [today] = useState(() => Date.now());
  const sections = useMemo(
    () =>
      days
        .map((day) => {
          const list = events.filter((e) => occursOn(e, day));
          const groups: Group[] = [];
          for (const e of list.filter((x) => !isAllDayish(x)).sort((a, b) => a.startTime - b.startTime)) {
            const label = bandOf(startHourOn(e, day));
            const last = groups.at(-1);
            if (last?.label === label) last.items.push(e);
            else groups.push({ label, items: [e] });
          }
          return { day, groups, allDay: list.filter(isAllDayish).sort((a, b) => a.startTime - b.startTime) };
        })
        .filter((s) => s.groups.length || s.allDay.length),
    [days, events],
  );

  if (sections.length === 0) return <Empty title="No events these days" body="Switch more calendars on, or go to another week." />;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {sections.map(({ day, groups, allDay }) => (
        <View key={day.getTime()} style={styles.day}>
          <Text style={[styles.dayTitle, sameDay(day, today) && { color: colors.brand }]} accessibilityRole="header">
            {sameDay(day, today) ? "Today · " : ""}
            {WEEKDAYS_SHORT[day.getDay()]}, {MONTHS_SHORT[day.getMonth()]} {day.getDate()}
          </Text>
          {groups.map((g) => (
            <View key={g.label}>
              <Text style={styles.band}>{g.label}</Text>
              {g.items.map((e) => (
                <AgendaRow key={e._id} event={e} onPress={() => onOpen(e)} />
              ))}
            </View>
          ))}
          {allDay.length ? <AllDay items={allDay} onOpen={onOpen} /> : null}
        </View>
      ))}
    </ScrollView>
  );
}

/** Exhibitions and other all-day listings repeat every day, so they sit last and start folded. */
function AllDay({ items, onOpen }: { items: CalEvent[]; onOpen: (e: CalEvent) => void }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? items : items.slice(0, ALL_DAY_SHOWN);
  return (
    <View>
      <Text style={styles.band}>All day</Text>
      {shown.map((e) => (
        <AgendaRow key={e._id} event={e} onPress={() => onOpen(e)} />
      ))}
      {items.length > ALL_DAY_SHOWN ? (
        <Pressable accessibilityRole="button" onPress={() => setExpanded(!expanded)} hitSlop={6} style={styles.moreButton}>
          <Text style={styles.more}>{expanded ? "Show fewer" : `${items.length - ALL_DAY_SHOWN} more all day`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, paddingBottom: 48, width: "100%", maxWidth: 760, alignSelf: "center" },
  day: { paddingTop: space.xl },
  dayTitle: { fontSize: 18, lineHeight: 23, fontWeight: "600", color: colors.ink },
  band: { ...type.tag, fontWeight: "600", color: colors.subtle, textTransform: "uppercase", letterSpacing: 0.6, paddingTop: space.md, paddingBottom: 2 },
  moreButton: { paddingVertical: space.sm },
  more: { ...type.label, color: colors.brand },
});
