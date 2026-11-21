import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { colors, space, type } from "@/constants/theme";
import { WEEKDAYS_SHORT, addDays, clock, isAllDayish, layoutDay, occursOn, sameDay } from "@/lib/dates";

import { MonthChip, TimeBlock } from "./blocks";
import type { CalEvent } from "./types";

const HOUR_H = 52;
const GUTTER = 52;
const ALL_DAY_ROWS = 3;

type Props = {
  days: Date[];
  events: CalEvent[];
  onOpen: (e: CalEvent) => void;
  onOpenDay: (d: Date) => void;
};

/** Google Calendar's day/week grid: an all-day lane, then hours with side-by-side overlaps. */
export function TimeGrid({ days, events, onOpen, onOpenDay }: Props) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [now, setNow] = useState(() => Date.now());
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    // Open on the morning, or a bit before now when today is in view.
    const showsToday = days.some((d) => sameDay(d, Date.now()));
    const hour = showsToday ? Math.max(7, new Date().getHours() - 2) : 8;
    const t = setTimeout(() => scroll.current?.scrollTo({ y: hour * HOUR_H, animated: false }), 0);
    return () => clearTimeout(t);
  }, [days]);

  const columns = useMemo(
    () =>
      days.map((d) => {
        const list = events.filter((e) => occursOn(e, d));
        const allDay = list.filter(isAllDayish).sort((a, b) => a.startTime - b.startTime);
        const from = d.getTime();
        const to = addDays(d, 1).getTime();
        const timed = list
          .filter((e) => !isAllDayish(e))
          .map((e) => ({ ...e, startTime: Math.max(e.startTime, from), endTime: Math.min(Math.max(e.endTime, e.startTime + 30 * 60_000), to) }));
        return { day: d, allDay, placed: layoutDay(timed) };
      }),
    [days, events],
  );
  const maxAllDay = Math.max(0, ...columns.map((c) => c.allDay.length));
  const lane = expanded ? maxAllDay : Math.min(maxAllDay, ALL_DAY_ROWS);

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <View style={{ width: GUTTER }} />
        {columns.map(({ day }) => {
          const isToday = sameDay(day, now);
          return (
            <Pressable key={day.getTime()} accessibilityRole="button" onPress={() => onOpenDay(day)} style={styles.head}>
              <Text style={[styles.headDow, isToday && { color: colors.brand }]}>{WEEKDAYS_SHORT[day.getDay()]}</Text>
              <View style={[styles.headDate, isToday && styles.headToday]}>
                <Text style={[styles.headDateText, type.numeric, isToday && { color: colors.white }]}>{day.getDate()}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {maxAllDay > 0 ? (
        <View style={styles.allDayRow}>
          <Pressable style={[styles.allDayLabel, { width: GUTTER }]} onPress={() => setExpanded(!expanded)} disabled={maxAllDay <= ALL_DAY_ROWS}>
            <Text style={styles.gutterText}>all day</Text>
            {maxAllDay > ALL_DAY_ROWS ? <Text style={[styles.gutterText, { color: colors.brand }]}>{expanded ? "less" : "more"}</Text> : null}
          </Pressable>
          {columns.map(({ day, allDay }) => (
            <View key={day.getTime()} style={styles.allDayCell}>
              {allDay.slice(0, lane).map((e) => (
                <MonthChip key={e._id} event={e} onPress={() => onOpen(e)} />
              ))}
              {!expanded && allDay.length > lane ? (
                <Pressable onPress={() => setExpanded(true)}>
                  <Text style={styles.more}>{allDay.length - lane} more</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ height: 24 * HOUR_H + 8 }}>
        <View style={styles.body}>
          <View style={{ width: GUTTER }}>
            {Array.from({ length: 24 }, (_, h) => (
              <Text key={h} style={[styles.hour, { top: h * HOUR_H - 7 }]}>
                {h === 0 ? "" : clock(new Date(2000, 0, 1, h).getTime())}
              </Text>
            ))}
          </View>
          {columns.map(({ day, placed }) => {
            const isToday = sameDay(day, now);
            const nowY = ((now - day.getTime()) / 3_600_000) * HOUR_H;
            return (
              <View key={day.getTime()} style={styles.col}>
                {Array.from({ length: 24 }, (_, h) => (
                  <View key={h} style={[styles.line, { top: h * HOUR_H }]} />
                ))}
                {placed.map(({ item, col, cols }) => {
                  const top = ((item.startTime - day.getTime()) / 3_600_000) * HOUR_H;
                  const height = Math.max(20, ((item.endTime - item.startTime) / 3_600_000) * HOUR_H - 2);
                  return (
                    <View key={item._id} style={{ position: "absolute", top, left: `${(col / cols) * 100}%`, width: `${100 / cols}%`, paddingRight: 2 }}>
                      <TimeBlock event={item} height={height} onPress={() => onOpen(events.find((e) => e._id === item._id) ?? item)} />
                    </View>
                  );
                })}
                {isToday ? (
                  <View pointerEvents="none" style={[styles.now, { top: nowY }]}>
                    <View style={styles.nowDot} />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  headRow: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line, paddingBottom: space.xs },
  head: { flex: 1, alignItems: "center", gap: 2 },
  headDow: { ...type.tag, color: colors.muted },
  headDate: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  headToday: { backgroundColor: colors.brand },
  headDateText: { fontSize: 20, lineHeight: 24, fontWeight: "500", color: colors.ink },
  allDayRow: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong, paddingVertical: 3 },
  allDayLabel: { alignItems: "flex-end", paddingRight: 6, paddingTop: 3 },
  allDayCell: { flex: 1, minWidth: 0, gap: 1, paddingHorizontal: 1, borderLeftWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  gutterText: { fontSize: 10, lineHeight: 13, color: colors.subtle },
  more: { fontSize: 11, fontWeight: "600", color: colors.muted, paddingHorizontal: 4 },
  body: { flexDirection: "row", height: 24 * HOUR_H },
  hour: { position: "absolute", right: 6, fontSize: 10, color: colors.subtle, ...type.numeric },
  col: { flex: 1, minWidth: 0, borderLeftWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  line: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  now: { position: "absolute", left: -1, right: 0, height: 2, backgroundColor: colors.brand, zIndex: 5 },
  nowDot: { position: "absolute", left: -5, top: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand },
});
