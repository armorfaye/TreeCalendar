import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { colors, radius, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { THEMES, type Theme } from "@/convex/lib/calendars";
import type { CORRECTION_KINDS } from "@/convex/schema";

type Kind = (typeof CORRECTION_KINDS)[number];

const KINDS: { id: Kind; label: string }[] = [
  { id: "time", label: "Wrong date or time" },
  { id: "place", label: "Wrong place" },
  { id: "tags", label: "Wrong kind of event" },
  { id: "cancelled", label: "Cancelled or postponed" },
  { id: "not_stanford", label: "Not open to Stanford students" },
  { id: "other", label: "Something else" },
];

/** "Suggest a correction": what's wrong, which kinds fit (several allowed), and an optional note. */
export function CorrectionForm({ eventId, themes, onDone, onCancel }: { eventId: Id<"events">; themes: Theme[]; onDone: () => void; onCancel: () => void }) {
  const submit = useMutation(api.corrections.submit);
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [picked, setPicked] = useState<Theme[]>(themes.filter((t) => t !== "other"));
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const flip = <T,>(list: T[], id: T) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const ready = kinds.length > 0 || note.trim().length > 0;

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await submit({ eventId, kinds, themes: kinds.includes("tags") ? picked : undefined, note: note.trim() || undefined });
      onDone();
    } catch (e) {
      setError(e instanceof ConvexError ? (e.data as { message?: string }).message ?? "Couldn't send. Try again." : "Couldn't send. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Suggest a correction</Text>
      <Text style={styles.sub}>What’s wrong with this listing? Pick all that apply.</Text>
      <View style={styles.list}>
        {KINDS.map((k) => {
          const on = kinds.includes(k.id);
          return (
            <Pressable key={k.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => setKinds(flip(kinds, k.id))} style={styles.row}>
              <View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="check" size={12} color={colors.white} strokeWidth={3} /> : null}</View>
              <Text style={styles.rowText}>{k.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {kinds.includes("tags") ? (
        <View style={{ gap: space.sm }}>
          <Text style={styles.sub}>Which kinds fit? An event can be more than one.</Text>
          <View style={styles.tags}>
            {THEMES.filter((t) => t.id !== "other").map((t) => {
              const on = picked.includes(t.id);
              return (
                <Pressable key={t.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => setPicked(flip(picked, t.id))} style={[styles.tag, on && styles.tagOn]}>
                  <Text style={[styles.tagText, on && { color: colors.white }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Add details, like the right time or room (optional)"
        placeholderTextColor={colors.subtle}
        multiline
        maxLength={1000}
        style={styles.note}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button label="Cancel" variant="ghost" onPress={onCancel} style={{ flex: 1 }} />
        <Button label="Send correction" onPress={send} loading={sending} disabled={!ready} style={{ flex: 2 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  title: { ...type.detailTitle, color: colors.ink },
  sub: { ...type.meta, color: colors.muted },
  list: { gap: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36 },
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 2, borderColor: colors.lineStrong, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  rowText: { ...type.body, color: colors.ink },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { paddingHorizontal: 10, height: 30, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, justifyContent: "center" },
  tagOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  tagText: { ...type.label, color: colors.ink },
  note: { ...type.body, color: colors.ink, minHeight: 72, borderWidth: 1, borderColor: colors.line, borderRadius: radius.input, padding: space.md, textAlignVertical: "top" },
  error: { ...type.meta, color: colors.danger },
  actions: { flexDirection: "row", gap: space.sm },
});
