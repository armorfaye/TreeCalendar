import { useAction, useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, SectionList, StyleSheet, Text, TextInput, View } from "react-native";

import { DateSheet, describeChoice } from "@/components/date-sheet";
import { EventCard } from "@/components/event-card";
import { Icon } from "@/components/icon";
import { Chip, Empty, SectionHeader, Screen } from "@/components/ui";
import { colors, layout, radius, space, type } from "@/constants/theme";
import { api } from "@/convex/_generated/api";
import type { FeedFilter } from "@/convex/events";
import { CATEGORIES, INTERESTS } from "@/convex/lib/categories";
import { groupByDay } from "@/lib/format";

const DEFAULT: FeedFilter = { when: "today" };

/** "Tonight · Free food · AI & CS · “Gates”" for the active ask. */
function describe(filter: FeedFilter) {
  return [
    describeChoice(filter),
    filter.freeFood ? "Free food" : null,
    filter.category ? CATEGORIES.find((c) => c.id === filter.category)?.label : null,
    ...(filter.tags ?? []).map((t) => INTERESTS.find((i) => i.id === t)?.label),
    filter.search ? `“${filter.search}”` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export default function Feed() {
  const [filter, setFilter] = useState<FeedFilter>(DEFAULT);
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [picking, setPicking] = useState(false);
  const ask = useAction(api.ask.parse);
  const events = useQuery(api.events.feed, { filter });

  const patch = (next: Partial<FeedFilter>) => setFilter((f) => ({ ...f, ...next }));
  const clearAsk = () => {
    setAsked(null);
    setQuestion("");
    setFilter((f) => ({ when: f.when, dates: f.dates, forYou: f.forYou }));
  };

  const submit = async () => {
    const text = question.trim();
    if (!text) return clearAsk();
    setAsking(true);
    try {
      const { by: _by, ...parsed } = await ask({ text });
      setFilter({ ...parsed, forYou: filter.forYou });
      setAsked(text);
    } catch {
      setAsked(null);
    } finally {
      setAsking(false);
    }
  };

  const sections = useMemo(() => {
    if (!events) return [];
    return filter.forYou ? [{ title: "Picked for you", data: events }] : groupByDay(events);
  }, [events, filter.forYou]);

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={type.screenTitle}>Ask</Text>
      </View>

      <View style={styles.askBox}>
        <Icon name="search" size={18} color={colors.subtle} />
        <TextInput
          testID="ask-input"
          value={question}
          onChangeText={setQuestion}
          onSubmitEditing={submit}
          placeholder="Ask: free food tonight near Gates"
          placeholderTextColor={colors.subtle}
          returnKeyType="search"
          style={styles.askInput}
          maxLength={200}
        />
        {asking ? <ActivityIndicator size="small" color={colors.brand} /> : null}
        {!asking && (question || asked) ? (
          <Pressable accessibilityLabel="Clear" hitSlop={8} onPress={clearAsk}>
            <Icon name="x" size={18} color={colors.subtle} />
          </Pressable>
        ) : null}
      </View>
      {asked ? (
        <Text testID="ask-summary" style={styles.summary}>
          Showing {describe(filter)}
        </Text>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipRow}>
        <Pressable testID="when-button" accessibilityRole="button" accessibilityLabel="Choose dates" onPress={() => setPicking(true)} style={({ pressed }) => [styles.dateButton, pressed && { opacity: 0.7 }]}>
          <Icon name="calendar" size={16} color={colors.white} />
          <Text style={styles.dateText}>{describeChoice(filter)}</Text>
          <Icon name="chevron-down" size={14} color={colors.white} strokeWidth={2} />
        </Pressable>
        <View style={styles.sep} />
        <Chip testID="filter-for-you" label="For you" selected={!!filter.forYou} onPress={() => patch({ forYou: !filter.forYou })} />
        <Chip testID="filter-free-food" label="Free food" selected={!!filter.freeFood} onPress={() => patch({ freeFood: filter.freeFood ? undefined : true })} />
        {CATEGORIES.filter((c) => c.id !== "other").map((c) => (
          <Chip
            key={c.id}
            testID={`category-${c.id}`}
            label={c.label}
            selected={filter.category === c.id}
            onPress={() => patch({ category: filter.category === c.id ? undefined : c.id })}
          />
        ))}
      </ScrollView>

      {picking ? <DateSheet visible value={filter} onClose={() => setPicking(false)} onChange={(next) => setFilter((f) => ({ ...f, when: next.when, dates: next.dates }))} /> : null}

      {events === undefined ? (
        <ActivityIndicator style={{ marginTop: 48 }} color={colors.brand} />
      ) : (
        <SectionList
          testID="feed-list"
          sections={sections}
          keyExtractor={(e) => e._id}
          renderItem={({ item }) => <EventCard event={item} />}
          renderSectionHeader={({ section }) => <SectionHeader title={section.title} />}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.list}
          keyboardDismissMode="on-drag"
          ListEmptyComponent={<Empty title="Nothing here yet" body="Try a different day or clear a filter." />}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: layout.screenPadding, paddingTop: space.sm, paddingBottom: space.md },
  askBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginHorizontal: layout.screenPadding,
    paddingHorizontal: space.md,
    height: 44,
    borderRadius: radius.input,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  askInput: { flex: 1, ...type.body, color: colors.ink, paddingVertical: 0 },
  summary: { ...type.meta, color: colors.muted, marginHorizontal: layout.screenPadding, marginTop: space.sm },
  chipRow: { flexGrow: 0, flexShrink: 0, marginTop: space.sm },
  chips: { gap: space.sm, paddingHorizontal: layout.screenPadding, alignItems: "center" },
  dateButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: layout.filterChipHeight,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
  },
  dateText: { ...type.label, color: colors.white },
  sep: { width: StyleSheet.hairlineWidth, height: 20, backgroundColor: colors.lineStrong },
  list: { paddingHorizontal: layout.screenPadding, paddingBottom: 40 },
});
