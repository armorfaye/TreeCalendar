import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";

import { Icon } from "@/components/icon";
import { colors, layout, radius, space, type } from "@/constants/theme";

/** Full-bleed background with a centered, phone-width column so wide browser windows don't stretch the layout. */
export function Screen({ children, edges = ["top"] }: { children: ReactNode; edges?: Edge[] }) {
  return (
    <SafeAreaView edges={edges} style={styles.screen}>
      <View style={styles.column}>{children}</View>
    </SafeAreaView>
  );
}

export function Brand({ size = 22 }: { size?: number }) {
  return (
    <View style={styles.brand} accessibilityRole="header">
      <Icon name="tree" size={size} color={colors.brand} strokeWidth={1.75} />
      <Text style={[styles.brandText, { fontSize: size * 0.85, lineHeight: size * 1.1 }]}>TreeCalendar</Text>
    </View>
  );
}

type ChipProps = { label: string; selected?: boolean; onPress: () => void; testID?: string; color?: string };

export function Chip({ label, selected, onPress, testID, color = colors.brand }: ChipProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && { backgroundColor: color, borderColor: color }, pressed && { opacity: 0.7 }]}
    >
      <Text style={[styles.chipText, selected && { color: colors.white }]}>{label}</Text>
    </Pressable>
  );
}

export function Centered({ children }: { children?: ReactNode }) {
  return <View style={styles.centered}>{children ?? <ActivityIndicator color={colors.brand} />}</View>;
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {body ? <Text style={styles.emptyBody}>{body}</Text> : null}
    </View>
  );
}

export function SectionHeader({ title }: { title: string }) {
  return <Text style={styles.section}>{title}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  column: { flex: 1, width: "100%", maxWidth: layout.maxContentWidth, alignSelf: "center" },
  brand: { flexDirection: "row", alignItems: "center", gap: 6 },
  brandText: { ...type.brand, color: colors.ink },
  chip: {
    height: layout.filterChipHeight,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  chipText: { ...type.label, color: colors.ink },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.lg, backgroundColor: colors.bg, padding: space.xxl },
  empty: { alignItems: "center", paddingVertical: 48, paddingHorizontal: space.xxl, gap: space.sm },
  emptyTitle: { ...type.cardTitle, color: colors.ink, textAlign: "center" },
  emptyBody: { ...type.meta, color: colors.muted, textAlign: "center" },
  section: { ...type.label, color: colors.muted, textTransform: "uppercase", letterSpacing: 0.6, paddingTop: space.lg, paddingBottom: space.sm },
});
