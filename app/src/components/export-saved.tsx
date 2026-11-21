import { useQuery } from "convex/react";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { AccountForm } from "@/components/add-to-calendar";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { colors, radius, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import { downloadIcs, googleImportUrl } from "@/lib/calendar";
import { useMarkAdded } from "@/lib/saves";

const FILE = "treecalendar-saved.ics";
const plural = (n: number) => `${n} event${n === 1 ? "" : "s"}`;

/**
 * Sends every upcoming saved event that isn't in the student's calendar yet as one .ics file,
 * and opens Google Calendar's Import page in their personal account. Web only for now: phones
 * add events one at a time through the system calendar sheet.
 */
export function ExportSaved() {
  const data = useQuery(api.saves.exportable);
  const me = useQuery(api.users.me);
  const markAdded = useMarkAdded();
  const [exported, setExported] = useState<number | null>(null);
  const [settingAccount, setSettingAccount] = useState(false);

  if (Platform.OS !== "web" || !data || !me || data.all.length === 0) return null;
  const account = me.calendarEmail;

  const run = (events: typeof data.all) => {
    if (!events.length) return;
    downloadIcs(events, FILE);
    window.open(googleImportUrl(account), "_blank", "noopener");
    void markAdded({ eventIds: events.map((e) => e._id) });
    setExported(events.length);
  };

  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <Icon name="calendar" size={20} color={colors.brand} />
        <Text style={styles.title}>Your calendar</Text>
      </View>

      {exported !== null ? (
        <View style={{ gap: space.sm }}>
          <Text style={styles.body}>
            Downloaded {plural(exported)} as {FILE}. In the Google Calendar tab that just opened, choose that file under Import, pick a calendar, and click Import.
          </Text>
          <View style={styles.row}>
            <Pressable accessibilityRole="link" onPress={() => window.open(googleImportUrl(account), "_blank", "noopener")}>
              <Text style={styles.link}>Open Google Calendar import again</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setExported(null)}>
              <Text style={styles.linkMuted}>Done</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          <Text style={styles.body}>
            {data.fresh.length
              ? `${plural(data.fresh.length)} you saved ${data.fresh.length === 1 ? "isn’t" : "aren’t"} in your calendar yet.`
              : `All ${plural(data.all.length)} you saved are already in your calendar.`}
          </Text>
          {data.fresh.length ? (
            <Button label={`Export ${plural(data.fresh.length)} to my calendar`} icon={<Icon name="calendar" size={16} color={colors.white} />} onPress={() => run(data.fresh)} />
          ) : null}
          <View style={styles.row}>
            {settingAccount || !account ? null : (
              <Text style={styles.small} numberOfLines={1}>
                Opens in {account}
              </Text>
            )}
            {!settingAccount ? (
              <Pressable accessibilityRole="button" onPress={() => setSettingAccount(true)}>
                <Text style={styles.link}>{account ? "Change" : "Choose a personal Google account"}</Text>
              </Pressable>
            ) : null}
            {data.fresh.length !== data.all.length ? (
              <Pressable accessibilityRole="button" onPress={() => run(data.all)}>
                <Text style={styles.linkMuted}>Export all {plural(data.all.length)} again</Text>
              </Pressable>
            ) : null}
          </View>
          {settingAccount ? (
            <AccountForm compact initial={account ?? ""} onSaved={() => setSettingAccount(false)} onCancel={() => setSettingAccount(false)} />
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.sm, padding: space.lg, borderRadius: radius.card, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, marginTop: space.md },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
  title: { ...type.cardTitle, color: colors.ink },
  body: { ...type.body, color: colors.ink },
  row: { flexDirection: "row", alignItems: "center", gap: space.lg, flexWrap: "wrap" },
  small: { ...type.meta, color: colors.muted, flexShrink: 1 },
  link: { ...type.label, color: colors.brand },
  linkMuted: { ...type.label, color: colors.muted, textDecorationLine: "underline" },
});
