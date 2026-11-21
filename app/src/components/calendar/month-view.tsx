import { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Empty } from "@/components/ui";
import { colors, space, type } from "@/constants/theme";
import { WEEKDAYS_SHORT, dayKey, isAllDayish, occursOn, sameDay } from "@/lib/dates";
import { dayHeader } from "@/lib/format";

import { AgendaRow, MonthChip } from "./blocks";
import type { CalEvent } from "./types";

type Props = {
  days: Date[];
  anchor: Date;
  events: CalEvent[];
  compact: boolean;
  onSelectDay: (d: Date) => void;
  onOpenDay: (d: Date) => void;
  onOpen: (e: CalEvent) => void;
};

/** Timed events first by start, then all-day listings. */
const order = (a: CalEvent, b: CalEvent) => Number(isAllDayish(a)) - Number(isAllDayish(b)) || a.startTime - b.startTime;

export function MonthView({ days, anchor, events, compact, onSelectDay, onOpenDay, onOpen }: Props) {
  const byDay = useMemo(() => {
    const map = new Map<number, CalEvent[]>();
    for (const d of days) map.set(d.getTime(), events.filter((e) => occursOn(e, d)).sort(order));
    return map;
  }, [days, events]);
  const today = new Date();
  const weeks = days.length / 7;
  const perCell = compact ? 0 : weeks > 5 ? 3 : 4;
  const selected = byDay.get(dayKey(anchor)) ?? [];

  const grid = (
    <View style={[styles.grid, compact ? null : { flex: 1 }]}>
      <View style={styles.weekdays}>
        {WEEKDAYS_SHORT.map((w) => (
          <Text key={w} style={styles.weekday}>
            {compact ? w[0] : w}
          </Text>
        ))}
      </View>
      {Array.from({ length: weeks }, (_, w) => (
        <View key={w} style={[styles.week, compact ? { height: 56 } : { flex: 1 }]}>
          {days.slice(w * 7, w * 7 + 7).map((d) => {
            const list = byDay.get(d.getTime()) ?? [];
            const inMonth = d.getMonth() === anchor.getMonth();
            const isToday = sameDay(d, today);
            const isSel = compact && sameDay(d, anchor);
            return (
              <Pressable
                key={d.getTime()}
                accessibilityRole="button"
                accessibilityLabel={`${d.toDateString()}, ${list.length} events`}
                onPress={() => (compact ? onSelectDay(d) : onOpenDay(d))}
                style={({ hovered }) => [styles.cell, !inMonth && styles.outside, hovered && !compact && styles.cellHover, isSel && styles.cellSelected]}
              >
                <View style={[styles.date, isToday && styles.today]}>
                  <Text style={[styles.dateText, type.numeric, !inMonth && { color: colors.subtle }, isToday && { color: colors.white }]}>{d.getDate()}</Text>
                </View>
                {compact ? (
                  <View style={styles.dotRow}>
                    {dedupeColors(list).map((c) => (
                      <View key={c} style={[styles.dot, { backgroundColor: c }]} />
                    ))}
                  </View>
                ) : (
                  <View style={styles.chips}>
                    {list.slice(0, perCell).map((e) => (
                      <MonthChip key={e._id} event={e} onPress={() => onOpen(e)} />
                    ))}
                    {list.length > perCell ? (
                      <Pressable accessibilityRole="button" onPress={() => onOpenDay(d)} hitSlop={4}>
                        <Text style={styles.more}>{list.length - perCell} more</Text>
                      </Pressable>
                    ) : null}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );

  if (!compact) return grid;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      {grid}
      <View style={styles.dayList}>
        <Text style={styles.dayTitle}>{dayHeader(anchor.getTime())}</Text>
        {selected.length ? selected.map((e) => <AgendaRow key={e._id} event={e} onPress={() => onOpen(e)} />) : <Empty title="Nothing on this day" body="Pick another day, or switch more calendars on." />}
      </View>
    </ScrollView>
  );
}

/** Up to five distinct calendar colors for a phone month cell. */
function dedupeColors(list: CalEvent[]) {
  return [...new Set(list.map((e) => e.color))].slice(0, 5);
}

const styles = StyleSheet.create({
  grid: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  weekdays: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  weekday: { flex: 1, textAlign: "center", ...type.tag, color: colors.muted, paddingVertical: 6 },
  week: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line, minHeight: 56 },
  cell: { flex: 1, minWidth: 0, borderRightWidth: StyleSheet.hairlineWidth, borderColor: colors.line, padding: 3, gap: 2, overflow: "hidden" },
  cellHover: { backgroundColor: "rgba(0,0,0,0.015)" },
  cellSelected: { backgroundColor: colors.brandSoft },
  outside: { backgroundColor: "rgba(0,0,0,0.02)" },
  date: { alignSelf: "center", minWidth: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  today: { backgroundColor: colors.brand },
  dateText: { fontSize: 12, fontWeight: "500", color: colors.ink },
  chips: { gap: 1 },
  more: { ...type.tag, fontSize: 11, fontWeight: "600", color: colors.muted, paddingHorizontal: 4 },
  dotRow: { flexDirection: "row", justifyContent: "center", gap: 3, flexWrap: "wrap" },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dayList: { paddingHorizontal: space.lg, paddingTop: space.lg },
  dayTitle: { ...type.bodyStrong, color: colors.ink, marginBottom: space.xs },
});
