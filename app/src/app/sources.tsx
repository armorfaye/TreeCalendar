import { useQuery } from "convex/react";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/icon";
import { Centered, Screen, SectionHeader } from "@/components/ui";
import { colors, layout, radius, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";

/**
 * Where TreeCalendar's events come from. Public (no sign-in), so the website can link here:
 * /sources on the web build.
 */
export default function Sources() {
  const data = useQuery(api.sources.list);

  return (
    <Screen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} hitSlop={8} style={styles.back}>
          <Icon name="chevron-left" size={20} color={colors.muted} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">
          Where our events come from
        </Text>
        <Text style={styles.body}>
          TreeCalendar collects events from public Stanford calendars and club pages, then sorts and tags them. Every event links back to where it was posted.
        </Text>

        <View style={styles.rules}>
          <Rule text="Only public listings. We never log in to anything, and we skip members-only and private events." />
          <Rule text="We follow each site’s robots.txt and send at most one request per second to any site." />
          <Rule text="We don’t collect who’s attending, RSVPs, or anyone’s contact details." />
          <Rule text="Calendars and emails you add yourself stay private to you and aren’t listed here." />
        </View>

        {data === undefined ? (
          <Centered>
            <Text style={styles.meta}>Loading…</Text>
          </Centered>
        ) : (
          <>
            <SectionHeader title="Sources" />
            {data.sources.map((s) => (
              <SourceRow key={s.name} {...s} />
            ))}

            {data.lists.length ? (
              <>
                <SectionHeader title="Mailing lists" />
                <Text style={styles.meta}>Open lists anyone can join. Events are read from their announcement emails.</Text>
                {data.lists.map((s) => (
                  <SourceRow key={s.name} {...s} />
                ))}
              </>
            ) : null}

            {data.discovered.count ? (
              <>
                <SectionHeader title={`Found automatically (${data.discovered.count})`} />
                <Text style={styles.meta}>
                  Club calendars and event pages linked from the sources above, such as a club’s public Luma calendar. They’re read the same way.
                </Text>
                <Text style={styles.discovered}>{data.discovered.names.join(" · ")}{data.discovered.count > data.discovered.names.length ? " · …" : ""}</Text>
              </>
            ) : null}
          </>
        )}

        <Text style={styles.fine}>
          Run a Stanford calendar we’re missing, or want yours removed? Tell us and we’ll add or drop it. TreeCalendar is a student project and isn’t affiliated with Stanford University.
        </Text>
      </ScrollView>
    </Screen>
  );
}

function Rule({ text }: { text: string }) {
  return (
    <View style={styles.rule}>
      <Icon name="check" size={16} color={colors.brand} strokeWidth={2} />
      <Text style={styles.ruleText}>{text}</Text>
    </View>
  );
}

type Row = { name: string; homepage: string | null; method: string; everyMinutes: number | null; lastUpdated: number | null; status: "ok" | "error" | "waiting" | "paused" };

function every(minutes: number | null) {
  if (minutes === null) return "when an email arrives";
  if (minutes < 60) return `every ${minutes} min`;
  const h = minutes / 60;
  return h < 24 ? `every ${h === 1 ? "hour" : `${h} hours`}` : `every ${Math.round(h / 24)} days`;
}

function updated(ms: number | null, status: Row["status"]) {
  if (status === "paused") return "paused";
  if (!ms) return "not read yet";
  const min = Math.round((Date.now() - ms) / 60_000);
  const ago = min < 60 ? `${Math.max(min, 1)} min ago` : min < 60 * 24 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} d ago`;
  return status === "error" ? `last try ${ago} had a problem` : `updated ${ago}`;
}

function SourceRow({ name, homepage, method, everyMinutes, lastUpdated, status }: Row) {
  const host = homepage?.startsWith("http") ? new URL(homepage).host.replace(/^www\./, "") : null;
  return (
    <Pressable
      accessibilityRole={homepage ? "link" : undefined}
      disabled={!homepage?.startsWith("http")}
      onPress={() => homepage && WebBrowser.openBrowserAsync(homepage)}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowName}>{name}</Text>
        <Text style={styles.meta}>
          {method} · checked {every(everyMinutes)}
        </Text>
        <Text style={[styles.meta, status === "error" && { color: colors.danger }]}>
          {host ? `${host} · ` : ""}
          {updated(lastUpdated, status)}
        </Text>
      </View>
      {homepage?.startsWith("http") ? <Icon name="external-link" size={16} color={colors.subtle} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPadding, paddingTop: space.lg, paddingBottom: 48, gap: space.sm, maxWidth: 720, width: "100%", alignSelf: "center" },
  back: { flexDirection: "row", alignItems: "center", gap: 2, alignSelf: "flex-start", minHeight: 32 },
  backText: { ...type.label, color: colors.muted },
  title: { ...type.detailTitle, color: colors.ink, marginTop: space.sm },
  body: { ...type.body, color: colors.muted },
  rules: { gap: space.sm, padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface, marginTop: space.md },
  rule: { flexDirection: "row", gap: space.sm, alignItems: "flex-start" },
  ruleText: { ...type.meta, color: colors.ink, flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  rowName: { ...type.bodyStrong, color: colors.ink },
  meta: { ...type.meta, color: colors.muted },
  discovered: { ...type.meta, color: colors.ink, lineHeight: 20 },
  fine: { ...type.tag, color: colors.subtle, marginTop: space.xl },
});
