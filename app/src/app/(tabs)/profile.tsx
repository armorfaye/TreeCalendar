import { useAuthActions } from "@convex-dev/auth/react";
import { useMutation, useQuery } from "convex/react";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from "react-native";

import { AccountForm } from "@/components/add-to-calendar";
import { Button } from "@/components/button";
import { InterestPicker } from "@/components/interest-picker";
import { SectionHeader, Screen } from "@/components/ui";
import { colors, layout, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";

export default function Profile() {
  const me = useQuery(api.users.me);
  const setInterests = useMutation(api.users.setInterests);
  const deleteAccount = useMutation(api.users.deleteAccount);
  const setCalendarEmail = useMutation(api.users.setCalendarEmail);
  const [editingCal, setEditingCal] = useState(false);
  const { signOut } = useAuthActions();
  const [draft, setDraft] = useState<string[] | null>(null);
  const interests = draft ?? me?.interests ?? [];

  const change = (next: string[]) => {
    setDraft(next);
    setInterests({ interests: next });
  };

  const leave = async () => {
    await signOut();
    router.replace("/sign-in");
  };

  const confirmDelete = () => {
    const run = async () => {
      await deleteAccount();
      await leave();
    };
    if (Platform.OS === "web") {
      if (window.confirm("Delete your account? Your saves, friends, and RSVPs are removed for good.")) run();
      return;
    }
    Alert.alert("Delete account?", "Your saves, friends, and RSVPs are removed for good.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: run },
    ]);
  };

  if (!me) return null;
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.who}>
          <View style={styles.avatar}>
            <Text style={styles.initials}>{(me.name ?? me.sunetId).split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</Text>
            {me.image ? <Image source={{ uri: me.image }} style={StyleSheet.absoluteFill} /> : null}
          </View>
          <View>
            <Text style={styles.name}>{me.name ?? me.sunetId}</Text>
            <Text style={styles.email}>{me.email}</Text>
          </View>
        </View>

        <SectionHeader title="Interests" />
        <InterestPicker selected={interests} onChange={change} />

        {Platform.OS === "web" ? (
          <>
            <SectionHeader title="Calendar" />
            <Text style={styles.note}>
              Stanford accounts can’t use Google Calendar, so “Add to calendar” opens events in a personal Google account instead.
            </Text>
            {editingCal || !me.calendarEmail ? (
              <AccountForm compact initial={me.calendarEmail ?? ""} onSaved={() => setEditingCal(false)} onCancel={me.calendarEmail ? () => setEditingCal(false) : undefined} />
            ) : (
              <View style={styles.calRow}>
                <Text style={styles.calEmail} numberOfLines={1}>
                  {me.calendarEmail}
                </Text>
                <Button label="Change" variant="ghost" onPress={() => setEditingCal(true)} />
                <Button label="Remove" variant="ghost" onPress={() => setCalendarEmail({ email: null })} />
              </View>
            )}
          </>
        ) : null}

        <SectionHeader title="Account" />
        <Button testID="sign-out" label="Sign out" variant="outline" onPress={leave} />
        <Button testID="delete-account" label="Delete account" variant="ghost" onPress={confirmDelete} />
        <Button label="Where our events come from" variant="ghost" onPress={() => router.push("/sources")} />
        <Text style={styles.fine}>
          Events come from public Stanford calendars and club pages. TreeCalendar is a student project and isn&apos;t affiliated with Stanford University.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPadding, paddingTop: space.lg, paddingBottom: 40, gap: space.sm },
  who: { flexDirection: "row", alignItems: "center", gap: space.md },
  avatar: { width: 52, height: 52, borderRadius: 26, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colors.brandSoft },
  initials: { ...type.bodyStrong, color: colors.brand },
  name: { ...type.detailTitle, color: colors.ink },
  email: { ...type.meta, color: colors.muted },
  note: { ...type.meta, color: colors.muted },
  calRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  calEmail: { ...type.bodyStrong, color: colors.ink, flex: 1 },
  fine: { ...type.tag, color: colors.subtle, marginTop: space.lg },
});
