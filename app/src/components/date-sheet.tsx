import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Chip } from "@/components/ui";
import { colors, radius, shadow, space, type } from "@/constants/theme";
import { MAX_DAYS_AHEAD, type When } from "@/convex/lib/when";

export const WHEN_OPTIONS: { id: When; label: string }[] = [
  { id: "now", label: "Now" },
  { id: "today", label: "Today" },
  { id: "tonight", label: "Tonight" },
  { id: "tomorrow", label: "Tomorrow" },
  { id: "weekend", label: "This weekend" },
  { id: "week", label: "Next 7 days" },
  { id: "upcoming", label: "Next 3 weeks" },
];

export type DateRange = { from: string; to: string };
export type DateChoice = { when: When; dates?: DateRange };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const pad = (n: number) => String(n).padStart(2, "0");
/** Local calendar day as "YYYY-MM-DD" (sorts as a string). */
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const short = (s: string) => {
  const d = fromIso(s);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
};

/** "Today", "Nov 22", "Nov 22 – 28", "Nov 29 – Dec 3". */
export function describeChoice({ when, dates }: DateChoice) {
  if (!dates) return WHEN_OPTIONS.find((w) => w.id === when)?.label ?? "Today";
  if (dates.from === dates.to) return short(dates.from);
  const a = fromIso(dates.from);
  const b = fromIso(dates.to);
  return a.getMonth() === b.getMonth() ? `${short(dates.from)} – ${b.getDate()}` : `${short(dates.from)} – ${short(dates.to)}`;
}

function MonthGrid({ year, month, start, end, min, max, onPick }: { year: number; month: number; start?: string; end?: string; min: string; max: string; onPick: (day: string) => void }) {
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => isoDay(new Date(year, month, i + 1)))];
  while (cells.length % 7) cells.push(null);
  const last = end ?? start;

  return (
    <View>
      <View style={styles.week}>
        {WEEKDAYS.map((w, i) => (
          <Text key={i} style={styles.weekday}>
            {w}
          </Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, row) => (
        <View key={row} style={styles.week}>
          {cells.slice(row * 7, row * 7 + 7).map((day, i) => {
            if (!day) return <View key={i} style={styles.cell} />;
            const disabled = day < min || day > max;
            const isEdge = day === start || day === last;
            const inside = !!start && !!last && day > start && day < last;
            return (
              <View key={day} style={[styles.cell, inside && styles.band, day === start && last !== start && styles.bandStart, day === last && last !== start && styles.bandEnd]}>
                <Pressable
                  testID={`day-${day}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isEdge, disabled }}
                  disabled={disabled}
                  onPress={() => onPick(day)}
                  style={[styles.day, isEdge && styles.dayEdge]}
                >
                  <Text style={[styles.dayText, type.numeric, disabled && { color: colors.lineStrong }, isEdge && { color: colors.white }, day === min && !isEdge && styles.today]}>
                    {Number(day.slice(8))}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function DateSheet({ visible, value, onClose, onChange }: { visible: boolean; value: DateChoice; onClose: () => void; onChange: (next: DateChoice) => void }) {
  const today = new Date();
  const min = isoDay(today);
  const max = isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + MAX_DAYS_AHEAD));
  const [start, setStart] = useState<string | undefined>(value.dates?.from);
  const [end, setEnd] = useState<string | undefined>(value.dates?.to);
  const initial = value.dates ? fromIso(value.dates.from) : today;
  const [view, setView] = useState({ year: initial.getFullYear(), month: initial.getMonth() });

  const minMonth = today.getFullYear() * 12 + today.getMonth();
  const maxDate = fromIso(max);
  const maxMonth = maxDate.getFullYear() * 12 + maxDate.getMonth();
  const current = view.year * 12 + view.month;
  const shift = (by: number) => {
    const next = current + by;
    setView({ year: Math.floor(next / 12), month: next % 12 });
  };

  const pick = (day: string) => {
    if (!start || end || day < start) {
      setStart(day);
      setEnd(undefined);
    } else setEnd(day);
  };

  const apply = () => {
    if (start) onChange({ when: value.when, dates: { from: start, to: end ?? start } });
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>When</Text>
            <Pressable accessibilityLabel="Close" hitSlop={10} onPress={onClose}>
              <Icon name="x" size={20} color={colors.muted} />
            </Pressable>
          </View>

          <View style={styles.presets}>
            {WHEN_OPTIONS.map((w) => (
              <Chip
                key={w.id}
                testID={`when-${w.id}`}
                label={w.label}
                selected={!value.dates && value.when === w.id}
                onPress={() => {
                  onChange({ when: w.id });
                  onClose();
                }}
              />
            ))}
          </View>

          <View style={styles.divider} />

          <View style={styles.monthRow}>
            <Pressable accessibilityLabel="Previous month" hitSlop={10} disabled={current <= minMonth} onPress={() => shift(-1)} style={current <= minMonth && { opacity: 0.25 }}>
              <Icon name="chevron-left" size={20} />
            </Pressable>
            <Text style={styles.month}>
              {LONG_MONTHS[view.month]} {view.year}
            </Text>
            <Pressable accessibilityLabel="Next month" hitSlop={10} disabled={current >= maxMonth} onPress={() => shift(1)} style={current >= maxMonth && { opacity: 0.25 }}>
              <Icon name="chevron-right" size={20} />
            </Pressable>
          </View>
          <MonthGrid year={view.year} month={view.month} start={start} end={end} min={min} max={max} onPick={pick} />

          <Text style={styles.hint}>
            {!start ? "Pick a start date" : !end ? `From ${short(start)} — pick an end date, or tap Show for one day` : `${describeChoice({ when: value.when, dates: { from: start, to: end } })}`}
          </Text>
          <View style={styles.footer}>
            <Button
              label="Clear"
              variant="ghost"
              style={{ flex: 1 }}
              onPress={() => {
                setStart(undefined);
                setEnd(undefined);
              }}
            />
            <Button testID="dates-apply" label="Show events" style={{ flex: 2 }} disabled={!start} onPress={apply} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const CELL = 44;

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "center", alignItems: "center", padding: space.lg },
  sheet: { width: "100%", maxWidth: 400, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md, ...shadow.card },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { ...type.cardTitle, color: colors.ink },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  monthRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: space.xs },
  month: { ...type.bodyStrong, color: colors.ink },
  week: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center", ...type.tag, color: colors.subtle, paddingVertical: space.xs },
  cell: { flex: 1, height: CELL, alignItems: "center", justifyContent: "center" },
  band: { backgroundColor: colors.brandSoft },
  bandStart: { backgroundColor: colors.brandSoft, borderTopLeftRadius: CELL / 2, borderBottomLeftRadius: CELL / 2 },
  bandEnd: { backgroundColor: colors.brandSoft, borderTopRightRadius: CELL / 2, borderBottomRightRadius: CELL / 2 },
  day: { width: CELL - 4, height: CELL - 4, borderRadius: (CELL - 4) / 2, alignItems: "center", justifyContent: "center" },
  dayEdge: { backgroundColor: colors.brand },
  dayText: { ...type.body, color: colors.ink },
  today: { color: colors.brand, fontWeight: "600" },
  hint: { ...type.meta, color: colors.muted, textAlign: "center" },
  footer: { flexDirection: "row", gap: space.sm },
});
