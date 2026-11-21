import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { colors, radius, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { checkCalendarEmail } from "@/convex/lib/calendarEmail";
import type { Id } from "@/convex/_generated/dataModel";
import { addToCalendar, downloadIcs, type CalendarEvent } from "@/lib/calendar";
import { useMarkAdded } from "@/lib/saves";

type Props = { event: CalendarEvent | null | undefined; leading?: ReactNode };

/**
 * "Add to calendar", with any sibling buttons (`leading`) in the same row. Phones use the system
 * calendar sheet. On the web it opens Google Calendar in the student's personal Google account,
 * asked for once and saved to their TreeCalendar account, because Stanford student accounts have
 * Google Calendar turned off. An .ics download is always offered as well.
 */
export function AddToCalendar({ event, leading }: Props) {
  const me = useQuery(api.users.me);
  const [asking, setAsking] = useState(false);
  const [added, setAdded] = useState(false);
  const web = Platform.OS === "web";
  const saved = me?.calendarEmail ?? null;

  const markAdded = useMarkAdded();
  // Anything going into your calendar is saved in TreeCalendar too.
  const record = () => {
    if (event?._id) void markAdded({ eventIds: [event._id as Id<"events">] });
  };

  const press = async () => {
    if (!event) return;
    if (!web) {
      const ok = await addToCalendar(event).catch(() => false);
      setAdded(ok);
      if (ok) record();
      return;
    }
    if (!saved) return setAsking(!asking);
    setAdded(true);
    record();
    void addToCalendar(event, saved);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {leading}
        <Button
          testID="add-to-calendar"
          label={added ? (web ? "Opened in Google Calendar" : "Added") : "Add to calendar"}
          variant="outline"
          disabled={!event || (web && me === undefined)}
          icon={<Icon name={added ? "check" : "calendar"} size={16} color={colors.brand} />}
          onPress={press}
          style={{ flex: 1 }}
        />
      </View>
      {web && me ? (
        asking ? (
          <AccountForm
            initial={saved ?? ""}
            event={event}
            onCancel={() => setAsking(false)}
            onSaved={(email) => {
              setAsking(false);
              if (event) {
                setAdded(true);
                record();
                void addToCalendar(event, email);
              }
            }}
          />
        ) : saved ? (
          <View style={styles.line}>
            <Text style={styles.lineText} numberOfLines={1}>
              Adds to {saved}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => setAsking(true)} hitSlop={6}>
              <Text style={styles.link}>Change</Text>
            </Pressable>
            {event ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  downloadIcs(event);
                  record();
                }}
                hitSlop={6}
              >
                <Text style={styles.link}>Download .ics</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null
      ) : null}
    </View>
  );
}

/** Asks for the personal Google account once. Also used on the Me tab. */
export function AccountForm({
  initial = "",
  event,
  onSaved,
  onCancel,
  compact = false,
}: {
  initial?: string;
  event?: CalendarEvent | null;
  onSaved?: (email: string) => void;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const setCalendarEmail = useMutation(api.users.setCalendarEmail);
  const markAdded = useMarkAdded();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const checked = checkCalendarEmail(value);
    if (!checked.ok) return setError(checked.message);
    setError(null);
    // Open Google Calendar now, while the click still counts as a user action (popup blockers).
    onSaved?.(checked.email);
    setSaving(true);
    try {
      await setCalendarEmail({ email: checked.email });
    } catch (e) {
      setError(e instanceof ConvexError ? ((e.data as { message?: string }).message ?? "Couldn't save that email") : "Couldn't save. Check your connection.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.form, compact && { padding: 0, backgroundColor: "transparent" }]}>
      {compact ? null : (
        <Text style={styles.formText}>
          Stanford accounts can’t use Google Calendar. Which personal Google account should events go to? You only need to set this once.
        </Text>
      )}
      <View style={styles.inputRow}>
        <TextInput
          value={value}
          onChangeText={(t) => {
            setValue(t);
            setError(null);
          }}
          onSubmitEditing={save}
          placeholder="you@gmail.com"
          placeholderTextColor={colors.subtle}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          inputMode="email"
          style={styles.input}
          accessibilityLabel="Personal Google account email"
        />
        <Button label={event ? "Save and add" : "Save"} onPress={save} loading={saving} disabled={!value.trim()} />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.line}>
        <Text style={styles.hint}>Sign in to that account in this browser too.</Text>
        {onCancel ? (
          <Pressable accessibilityRole="button" onPress={onCancel} hitSlop={6}>
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
        ) : null}
        {event ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              downloadIcs(event);
              if (event._id) void markAdded({ eventIds: [event._id as Id<"events">] });
            }}
            hitSlop={6}
          >
            <Text style={styles.link}>Download .ics instead</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  row: { flexDirection: "row", gap: space.sm },
  line: { flexDirection: "row", alignItems: "center", gap: space.md, flexWrap: "wrap" },
  lineText: { ...type.meta, color: colors.muted, flexShrink: 1 },
  link: { ...type.label, color: colors.brand },
  form: { gap: space.sm, padding: space.md, borderRadius: radius.card, backgroundColor: colors.bg },
  formText: { ...type.meta, color: colors.ink },
  inputRow: { flexDirection: "row", gap: space.sm, alignItems: "center" },
  input: { flex: 1, ...type.body, color: colors.ink, height: 44, paddingHorizontal: space.md, borderRadius: radius.input, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  error: { ...type.meta, color: colors.danger },
  hint: { ...type.tag, color: colors.subtle, flexShrink: 1 },
});
