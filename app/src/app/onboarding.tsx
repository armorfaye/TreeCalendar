import { useMutation, useQuery } from "convex/react";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/button";
import { Screen } from "@/components/ui";
import { InterestPicker } from "@/components/interest-picker";
import { colors, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";

export default function Onboarding() {
  const me = useQuery(api.users.me);
  const setInterests = useMutation(api.users.setInterests);
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const first = me?.name?.split(" ")[0];

  const done = async () => {
    setSaving(true);
    try {
      await setInterests({ interests: picked });
      router.replace("/feed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{first ? `Hi ${first}! ` : ""}What are you into?</Text>
        <Text style={styles.body}>Pick a few. We&apos;ll put matching events first in For You. You can change these anytime.</Text>
        <InterestPicker selected={picked} onChange={setPicked} />
      </ScrollView>
      <View style={styles.footer}>
        <Button testID="onboarding-done" label={picked.length ? "Show me events" : "Skip for now"} variant={picked.length ? "primary" : "outline"} loading={saving} onPress={done} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.xxl, gap: space.lg, paddingTop: 48 },
  title: { ...type.onboardingTitle, color: colors.ink },
  body: { ...type.body, color: colors.muted },
  footer: { padding: space.xxl },
});
