import { useQuery } from "convex/react";
import { ActivityIndicator, SectionList, StyleSheet, Text } from "react-native";

import { EventCard } from "@/components/event-card";
import { ExportSaved } from "@/components/export-saved";
import { Empty, SectionHeader, Screen } from "@/components/ui";
import { colors, layout, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";

export default function Saved() {
  const saved = useQuery(api.saves.list);
  const sections = saved
    ? [
        { title: "Coming up", data: saved.upcoming },
        ...(saved.past.length ? [{ title: "Past", data: saved.past }] : []),
      ].filter((s) => s.data.length)
    : [];

  return (
    <Screen>
      <Text style={styles.title}>Saved</Text>
      {saved === undefined ? (
        <ActivityIndicator style={{ marginTop: 48 }} color={colors.brand} />
      ) : (
        <SectionList
          testID="saved-list"
          sections={sections}
          keyExtractor={(e) => e._id}
          renderItem={({ item }) => <EventCard event={item} />}
          renderSectionHeader={({ section }) => <SectionHeader title={section.title} />}
          ListHeaderComponent={<ExportSaved />}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Empty title="No saved events" body="Tap the bookmark on any event to keep it here. Tapping “I'm going” saves it too." />}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.screenTitle, color: colors.ink, paddingHorizontal: layout.screenPadding, paddingTop: space.sm },
  list: { paddingHorizontal: layout.screenPadding, paddingBottom: 40 },
});
