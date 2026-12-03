import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { colors, radius, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";

import type { MyCalendar } from "./types";

type Props = { visible: boolean; calendars: MyCalendar[]; compact: boolean; onClose: () => void };

/** Where each service hides its subscribe link. */
const HELP: { id: string; title: string; steps: string }[] = [
  {
    id: "outlook",
    title: "Stanford Outlook (email invites, meetings)",
    steps:
      "Open Outlook on the web → Settings (gear) → Calendar → Shared calendars → Publish a calendar. Pick “Calendar” and “Can view all details”, press Publish, then copy the ICS link. Meetings you accept from email show up here.",
  },
  { id: "canvas", title: "Canvas (assignments, course events)", steps: "canvas.stanford.edu → Calendar → “Calendar Feed” at the bottom of the right sidebar → copy the link." },
  {
    id: "google",
    title: "Personal Google Calendar",
    steps: "Google Calendar → Settings → pick the calendar → Integrate calendar → copy “Secret address in iCal format”.",
  },
  { id: "apple", title: "iCloud / Apple Calendar", steps: "Calendar app → share the calendar → turn on Public Calendar → copy the webcal:// link." },
  { id: "other", title: "Anything else", steps: "Any link ending in .ics, or that starts with webcal://, works: club calendars, team schedules, course sites." },
];

const errorText = (e: unknown, fallback: string) => (e instanceof ConvexError ? ((e.data as { message?: string }).message ?? fallback) : fallback);

function ago(ms: number) {
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/** Add, rename, refresh and remove the student's own calendars. */
export function MyCalendarsSheet({ visible, calendars, compact, onClose }: Props) {
  return (
    <Modal visible={visible} transparent animationType={compact ? "slide" : "fade"} onRequestClose={onClose}>
      <Pressable style={[styles.scrim, compact ? styles.scrimSheet : styles.scrimCenter]} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={[styles.card, compact ? styles.sheet : styles.popover]} onPress={() => {}}>
          <ScrollView bounces={false} contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
            <View style={styles.head}>
              <Text style={styles.title} accessibilityRole="header">
                My calendars
              </Text>
              <Pressable accessibilityLabel="Close" onPress={onClose} hitSlop={8}>
                <Icon name="x" size={20} />
              </Pressable>
            </View>
            <Text style={styles.sub}>
              Your own events show next to campus events, and only you can see them. Paste a calendar’s subscribe link; it updates every hour.
            </Text>

            {calendars.map((c) => (
              <CalendarItem key={c._id} calendar={c} />
            ))}

            <ForwardEmails hasAddress={calendars.some((c) => c.kind === "email")} />
            <AddForm />
            <Help />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function CalendarItem({ calendar: c }: { calendar: MyCalendar }) {
  const rename = useMutation(api.myCalendars.rename);
  const refresh = useMutation(api.myCalendars.refresh);
  const remove = useMutation(api.myCalendars.remove);
  const [name, setName] = useState(c.name);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e, "Something went wrong. Try again."));
    }
  };

  const isEmail = c.kind === "email";
  const status = c.lastError
    ? null
    : isEmail
      ? c.lastFetchedAt
        ? `${c.eventCount ?? 0} events · last email ${ago(c.lastFetchedAt)}`
        : "Waiting for your first email"
      : c.syncing
        ? "Importing…"
        : `${c.eventCount ?? 0} events · updated ${c.lastFetchedAt ? ago(c.lastFetchedAt) : "—"}`;

  return (
    <View style={styles.item}>
      <TextInput
        value={name}
        onChangeText={setName}
        onBlur={() => {
          if (name.trim() && name.trim() !== c.name) run(() => rename({ id: c._id, name }));
          else setName(c.name);
        }}
        maxLength={60}
        accessibilityLabel="Calendar name"
        style={styles.nameInput}
      />
      <Text style={styles.host} selectable>
        {isEmail ? `Forward to ${c.host}` : c.host}
      </Text>
      {status ? <Text style={styles.status}>{status}</Text> : null}
      {c.lastError ? <Text style={styles.error}>{c.lastError}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.itemActions}>
        {isEmail ? (
          <ActionLink label="Copy address" onPress={() => copyText(c.host)} />
        ) : (
          <ActionLink icon="refresh" label="Refresh now" onPress={() => run(() => refresh({ id: c._id }))} />
        )}
        {confirming ? (
          <>
            <ActionLink label="Cancel" onPress={() => setConfirming(false)} />
            <ActionLink icon="trash" label="Remove calendar" danger onPress={() => run(() => remove({ id: c._id }))} />
          </>
        ) : (
          <ActionLink icon="trash" label="Remove" onPress={() => setConfirming(true)} />
        )}
      </View>
    </View>
  );
}

function ActionLink({ icon, label, danger, onPress }: { icon?: "refresh" | "trash"; label: string; danger?: boolean; onPress: () => void }) {
  const tone = danger ? colors.danger : colors.muted;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
      {icon ? <Icon name={icon} size={15} color={tone} /> : null}
      <Text style={[styles.actionText, { color: tone }, danger && { fontWeight: "600" }]}>{label}</Text>
    </Pressable>
  );
}

async function copyText(text: string) {
  if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
    await navigator.clipboard.writeText(text).catch(() => {});
    return;
  }
  await Share.share({ message: text }).catch(() => {});
}

/** A private address the student forwards club emails to; their events land in a calendar of their own. */
function ForwardEmails({ hasAddress }: { hasAddress: boolean }) {
  const status = useQuery(api.inbound.forwarding);
  const create = useMutation(api.inbound.createForwardingAddress);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!status?.available || hasAddress) return hasAddress ? <ForwardTips /> : null;

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      await create();
    } catch (e) {
      setError(errorText(e, "Couldn't make an address. Try again."));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.add}>
      <Text style={styles.sectionTitle}>Club emails</Text>
      <Text style={styles.sub2}>
        Get a private address to forward club and mailing-list emails to. An AI model pulls out the events, and they go into a calendar only you can see. The email itself isn’t kept.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button label="Get my forwarding address" variant="outline" onPress={submit} loading={sending} />
    </View>
  );
}

function ForwardTips() {
  return (
    <View style={styles.add}>
      <Text style={styles.sectionTitle}>Forwarding club emails</Text>
      <Text style={styles.sub2}>
        Forward any event email to your address above. To do it automatically in Outlook on the web: Settings → Mail → Rules → Add new rule, pick the club’s list or sender, then “Forward to” your address. Removing the calendar turns the address off.
      </Text>
    </View>
  );
}

function AddForm() {
  const add = useMutation(api.myCalendars.add);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      await add({ url, name: name.trim() || undefined });
      setUrl("");
      setName("");
    } catch (e) {
      setError(errorText(e, "Couldn't add that calendar. Check your connection and try again."));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.add}>
      <Text style={styles.sectionTitle}>Add a calendar</Text>
      <TextInput
        value={url}
        onChangeText={setUrl}
        placeholder="https://… or webcal://… subscribe link"
        placeholderTextColor={colors.subtle}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        accessibilityLabel="Calendar subscribe link"
        style={styles.input}
      />
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Name (optional), e.g. Classes"
        placeholderTextColor={colors.subtle}
        maxLength={60}
        accessibilityLabel="Calendar name"
        style={styles.input}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button label="Add calendar" icon={<Icon name="plus" size={16} color={colors.white} strokeWidth={2} />} onPress={submit} loading={sending} disabled={!url.trim()} />
      <Text style={styles.fine}>The link works like a password for that calendar. Only TreeCalendar’s server reads it; it’s never shown to anyone, including friends.</Text>
    </View>
  );
}

function Help() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <View style={{ gap: 2 }}>
      <Text style={styles.sectionTitle}>Where do I find the link?</Text>
      {HELP.map((h) => (
        <View key={h.id}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === h.id }} onPress={() => setOpen(open === h.id ? null : h.id)} style={styles.helpRow}>
            <Text style={styles.helpTitle}>{h.title}</Text>
            <Icon name={open === h.id ? "chevron-down" : "chevron-right"} size={16} color={colors.muted} />
          </Pressable>
          {open === h.id ? <Text style={styles.helpSteps}>{h.steps}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(20, 16, 16, 0.32)" },
  scrimCenter: { alignItems: "center", justifyContent: "center", padding: space.xxl },
  scrimSheet: { justifyContent: "flex-end" },
  card: { backgroundColor: colors.surface, overflow: "hidden" },
  popover: { width: "100%", maxWidth: 500, maxHeight: "90%", borderRadius: radius.lg },
  sheet: { maxHeight: "92%", borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  inner: { padding: space.xl, gap: space.lg },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { ...type.detailTitle, color: colors.ink },
  sub: { ...type.meta, color: colors.muted, marginTop: -space.sm },
  sub2: { ...type.meta, color: colors.muted },
  item: { gap: 2, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  nameInput: { ...type.bodyStrong, color: colors.ink, paddingVertical: 2, outlineStyle: "none" } as object,
  host: { ...type.tag, color: colors.subtle },
  status: { ...type.tag, color: colors.muted },
  itemActions: { flexDirection: "row", gap: space.lg, marginTop: space.xs, flexWrap: "wrap" },
  action: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 28 },
  actionText: { ...type.label },
  add: { gap: space.sm, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  sectionTitle: { ...type.bodyStrong, color: colors.ink },
  input: { ...type.body, color: colors.ink, borderWidth: 1, borderColor: colors.line, borderRadius: radius.input, paddingHorizontal: space.md, height: 42 },
  error: { ...type.meta, color: colors.danger },
  fine: { ...type.tag, color: colors.subtle },
  helpRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 36, gap: space.sm },
  helpTitle: { ...type.body, color: colors.ink, flexShrink: 1 },
  helpSteps: { ...type.meta, color: colors.muted, paddingBottom: space.sm },
});
