import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/icon";
import { colors, radius, space, type } from "@/constants/theme";
import { HOSTS, PALETTE, THEME_GROUPS, THEMES, type Host, type Swatch, type Theme } from "@/convex/lib/calendars";
import { hostColor, mineColor, themeColor, toggled, type CalendarPrefs } from "@/lib/calendar-prefs";
import { MONTHS_LONG, addMonths, monthDays, sameDay } from "@/lib/dates";

import type { MyCalendar } from "./types";

type Props = {
  prefs: CalendarPrefs;
  update: (patch: Partial<CalendarPrefs> | ((p: CalendarPrefs) => Partial<CalendarPrefs>)) => void;
  anchor: Date;
  onPickDay: (d: Date) => void;
  counts: { hosts: Partial<Record<Host, number>>; themes: Partial<Record<Theme, number>>; mine: Record<string, number> };
  myCalendars: MyCalendar[];
  onManageMine: () => void;
};

/** Google Calendar's left rail: a small month, then the calendars you can switch on and recolor. */
export function Sidebar({ prefs, update, anchor, onPickDay, counts, myCalendars, onManageMine }: Props) {
  const [editing, setEditing] = useState<string | null>(null);

  const setHostColor = (id: Host, swatch: Swatch) => update((p) => ({ hostColors: { ...p.hostColors, [id]: swatch } }));
  const setThemeColor = (id: Theme, swatch: Swatch) => update((p) => ({ themeColors: { ...p.themeColors, [id]: swatch } }));

  return (
    <ScrollView style={styles.rail} contentContainerStyle={styles.railContent}>
      <MiniMonth anchor={anchor} onPick={onPickDay} />

      <Section title="My calendars" action={{ label: myCalendars.length ? "Manage" : "Add", onPress: onManageMine }}>
        {myCalendars.length === 0 ? (
          <Pressable accessibilityRole="button" onPress={onManageMine} style={({ pressed }) => [styles.addMine, pressed && styles.pressed]}>
            <Icon name="plus" size={16} color={colors.brand} strokeWidth={2} />
            <Text style={styles.addMineText}>Add your Outlook, Canvas or Google calendar to see classes and meetings here</Text>
          </Pressable>
        ) : (
          myCalendars.map((c, i) => (
            <View key={c._id}>
              <CalendarRow
                label={c.name}
                hint={c.host}
                count={counts.mine[c._id]}
                color={mineColor(prefs, c._id, i)}
                on={!prefs.hiddenMine.includes(c._id)}
                onToggle={() => update((p) => ({ hiddenMine: toggled(p.hiddenMine, c._id) }))}
                editing={editing === `mine:${c._id}`}
                onEdit={() => setEditing(editing === `mine:${c._id}` ? null : `mine:${c._id}`)}
                onPickColor={(s) => {
                  update((p) => ({ mineColors: { ...p.mineColors, [c._id]: s } }));
                  setEditing(null);
                }}
              />
              {c.lastError ? (
                <Pressable accessibilityRole="button" onPress={onManageMine}>
                  <Text style={styles.mineError} numberOfLines={2}>
                    {c.lastError}
                  </Text>
                </Pressable>
              ) : c.syncing ? (
                <Text style={styles.mineStatus}>Importing…</Text>
              ) : null}
            </View>
          ))
        )}
      </Section>

      <Section title="Show">
        <Toggle label="Free food only" on={prefs.freeFoodOnly} color={colors.gold} onPress={() => update((p) => ({ freeFoodOnly: !p.freeFoodOnly }))} />
        <Toggle label="Saved only" on={prefs.savedOnly} color={colors.ink} onPress={() => update((p) => ({ savedOnly: !p.savedOnly }))} />
      </Section>

      <Section
        title="Who's hosting"
        action={prefs.colorBy === "host" ? undefined : { label: "Color by host", onPress: () => update({ colorBy: "host" }) }}
      >
        {HOSTS.map((h) => (
          <CalendarRow
            key={h.id}
            label={h.label}
            hint={h.hint}
            count={counts.hosts[h.id]}
            color={hostColor(prefs, h.id)}
            on={!prefs.hiddenHosts.includes(h.id)}
            onToggle={() => update((p) => ({ hiddenHosts: toggled(p.hiddenHosts, h.id) }))}
            editing={editing === `host:${h.id}`}
            onEdit={() => setEditing(editing === `host:${h.id}` ? null : `host:${h.id}`)}
            onPickColor={(s) => {
              setHostColor(h.id, s);
              setEditing(null);
            }}
          />
        ))}
      </Section>

      <Section
        title="What kind"
        action={prefs.colorBy === "theme" ? undefined : { label: "Color by kind", onPress: () => update({ colorBy: "theme" }) }}
      >
        {[...THEME_GROUPS, { id: null, label: null }].map((g) => {
          const items = THEMES.filter((t) => t.group === g.id);
          const allOn = items.every((t) => !prefs.hiddenThemes.includes(t.id));
          return (
            <View key={g.id ?? "rest"} style={styles.group}>
              {g.label ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${allOn ? "Hide" : "Show"} all ${g.label}`}
                  onPress={() =>
                    update((p) => ({
                      hiddenThemes: allOn ? [...new Set([...p.hiddenThemes, ...items.map((t) => t.id)])] : p.hiddenThemes.filter((id) => !items.some((t) => t.id === id)),
                    }))
                  }
                  style={styles.groupHeader}
                >
                  <Text style={styles.groupLabel}>{g.label}</Text>
                  <Text style={styles.groupAction}>{allOn ? "Hide all" : "Show all"}</Text>
                </Pressable>
              ) : null}
              {items.map((t) => (
                <CalendarRow
                  key={t.id}
                  label={t.label}
                  count={counts.themes[t.id]}
                  color={themeColor(prefs, t.id)}
                  on={!prefs.hiddenThemes.includes(t.id)}
                  onToggle={() => update((p) => ({ hiddenThemes: toggled(p.hiddenThemes, t.id) }))}
                  editing={editing === `theme:${t.id}`}
                  onEdit={() => setEditing(editing === `theme:${t.id}` ? null : `theme:${t.id}`)}
                  onPickColor={(s) => {
                    setThemeColor(t.id, s);
                    setEditing(null);
                  }}
                />
              ))}
            </View>
          );
        })}
      </Section>

      <Text style={styles.footnote}>
        Events are colored by {prefs.colorBy === "theme" ? "what kind they are" : "who's hosting"}. Tap a color dot to change it.
      </Text>
    </ScrollView>
  );
}

function Section({ title, action, children }: { title: string; action?: { label: string; onPress: () => void }; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {action ? (
          <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={6}>
            <Text style={styles.sectionAction}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Checkbox({ on, color }: { on: boolean; color: string }) {
  return (
    <View style={[styles.box, { borderColor: color }, on && { backgroundColor: color }]}>
      {on ? <Icon name="check" size={13} color={colors.white} strokeWidth={3} /> : null}
    </View>
  );
}

function Toggle({ label, on, color, onPress }: { label: string; on: boolean; color: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Checkbox on={on} color={color} />
      <Text style={styles.rowLabel}>{label}</Text>
    </Pressable>
  );
}

type RowProps = {
  label: string;
  hint?: string;
  count?: number;
  color: string;
  on: boolean;
  onToggle: () => void;
  editing: boolean;
  onEdit: () => void;
  onPickColor: (s: Swatch) => void;
};

function CalendarRow({ label, hint, count, color, on, onToggle, editing, onEdit, onPickColor }: RowProps) {
  return (
    <View>
      <View style={styles.rowWrap}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: on }}
          accessibilityHint={hint}
          onPress={onToggle}
          style={({ pressed }) => [styles.row, { flex: 1 }, pressed && styles.pressed]}
        >
          <Checkbox on={on} color={color} />
          <Text style={[styles.rowLabel, !on && { color: colors.subtle }]} numberOfLines={1}>
            {label}
          </Text>
          {count ? <Text style={styles.count}>{count}</Text> : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Change color for ${label}`} hitSlop={6} onPress={onEdit} style={styles.dotButton}>
          <View style={[styles.dot, { backgroundColor: color }, editing && styles.dotEditing]} />
        </Pressable>
      </View>
      {editing ? (
        <View style={styles.palette}>
          {PALETTE.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={p.label}
              onPress={() => onPickColor(p.id)}
              style={({ pressed }) => [styles.swatch, { backgroundColor: p.hex }, pressed && { transform: [{ scale: 0.9 }] }]}
            >
              {p.hex === color ? <Icon name="check" size={12} color={colors.white} strokeWidth={3} /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const WEEK_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];

function MiniMonth({ anchor, onPick }: { anchor: Date; onPick: (d: Date) => void }) {
  const [month, setMonth] = useState(() => new Date(anchor.getFullYear(), anchor.getMonth(), 1));
  const [lastAnchor, setLastAnchor] = useState(anchor);
  if (!sameDay(lastAnchor, anchor)) {
    setLastAnchor(anchor);
    setMonth(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
  }
  const days = monthDays(month);
  const today = new Date();
  return (
    <View style={styles.mini}>
      <View style={styles.miniHeader}>
        <Text style={styles.miniTitle}>
          {MONTHS_LONG[month.getMonth()]} {month.getFullYear()}
        </Text>
        <View style={styles.miniNav}>
          <Pressable accessibilityLabel="Previous month" hitSlop={6} onPress={() => setMonth(addMonths(month, -1))}>
            <Icon name="chevron-left" size={18} color={colors.muted} />
          </Pressable>
          <Pressable accessibilityLabel="Next month" hitSlop={6} onPress={() => setMonth(addMonths(month, 1))}>
            <Icon name="chevron-right" size={18} color={colors.muted} />
          </Pressable>
        </View>
      </View>
      <View style={styles.miniGrid}>
        {WEEK_INITIALS.map((w, i) => (
          <Text key={`w${i}`} style={styles.miniWeekday}>
            {w}
          </Text>
        ))}
        {days.map((d) => {
          const inMonth = d.getMonth() === month.getMonth();
          const isToday = sameDay(d, today);
          const selected = sameDay(d, anchor);
          return (
            <Pressable
              key={d.getTime()}
              accessibilityRole="button"
              accessibilityLabel={d.toDateString()}
              onPress={() => onPick(d)}
              style={styles.miniCell}
            >
              <View style={[styles.miniDay, selected && styles.miniSelected, isToday && styles.miniToday]}>
                <Text style={[styles.miniDayText, !inMonth && { color: colors.subtle }, selected && { color: colors.brand, fontWeight: "600" }, isToday && { color: colors.white, fontWeight: "600" }]}>
                  {d.getDate()}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { flex: 1 },
  railContent: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xxxl, gap: space.xl },
  section: { gap: 2 },
  sectionHeader: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: space.xs },
  sectionTitle: { ...type.bodyStrong, color: colors.ink },
  sectionAction: { ...type.tag, color: colors.brand },
  group: { marginTop: space.xs },
  groupHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingVertical: 4 },
  groupLabel: { ...type.label, color: colors.muted },
  groupAction: { ...type.tag, color: colors.subtle },
  rowWrap: { flexDirection: "row", alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 34, borderRadius: radius.xs },
  pressed: { opacity: 0.6 },
  rowLabel: { ...type.body, color: colors.ink, flexShrink: 1 },
  count: { ...type.tag, ...type.numeric, color: colors.subtle, marginLeft: "auto", paddingLeft: space.sm },
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dotButton: { width: 30, height: 34, alignItems: "flex-end", justifyContent: "center" },
  dot: { width: 12, height: 12, borderRadius: 6 },
  dotEditing: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.surface, outlineColor: colors.ink, outlineWidth: 1.5, outlineStyle: "solid" },
  palette: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingLeft: 28, paddingVertical: space.sm },
  swatch: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  footnote: { ...type.tag, color: colors.subtle },
  addMine: { flexDirection: "row", alignItems: "flex-start", gap: space.sm, paddingVertical: space.xs },
  addMineText: { ...type.meta, color: colors.muted, flex: 1 },
  mineStatus: { ...type.tag, color: colors.subtle, paddingLeft: 28, marginTop: -4 },
  mineError: { ...type.tag, color: colors.danger, paddingLeft: 28, marginTop: -4 },
  mini: { gap: space.xs },
  miniHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  miniTitle: { ...type.label, color: colors.ink },
  miniNav: { flexDirection: "row", gap: space.sm },
  miniGrid: { flexDirection: "row", flexWrap: "wrap" },
  miniWeekday: { width: `${100 / 7}%`, textAlign: "center", ...type.tag, fontSize: 11, color: colors.subtle, paddingVertical: 2 },
  miniCell: { width: `${100 / 7}%`, alignItems: "center", paddingVertical: 1 },
  miniDay: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  miniSelected: { backgroundColor: colors.brandSoft },
  miniToday: { backgroundColor: colors.brand },
  miniDayText: { fontSize: 12, color: colors.ink, ...type.numeric },
});
