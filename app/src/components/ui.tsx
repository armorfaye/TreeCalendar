import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Link } from "expo-router";
import { SafeAreaView, useSafeAreaInsets, type Edge } from "react-native-safe-area-context";

import { Logo } from "@/components/logo";
import { colors, fonts, layout, radius, space, type } from "@/constants/theme";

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
      <Logo size={Math.round(size * 1.2)} />
      <Text style={[styles.brandText, { fontSize: size * 0.95, lineHeight: size * 1.2 }]}>Canopy</Text>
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
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  brandText: { ...type.brand, ...(fonts.serif ? { fontFamily: fonts.serif } : null), fontWeight: "600", letterSpacing: -0.2, color: colors.ink },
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

/** The bar at the top of every signed-in page: the Canopy logo and name, linking home to the calendar. */
export function AppHeader() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[headerStyles.bar, { paddingTop: insets.top + 10 }]}>
      <Link href="/calendar" asChild>
        <Pressable accessibilityRole="link" accessibilityLabel="Canopy home" style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <Brand size={20} />
        </Pressable>
      </Link>
    </View>
  );
}

const headerStyles = StyleSheet.create({
  bar: { paddingHorizontal: 20, paddingBottom: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: "row", alignItems: "center" },
});
