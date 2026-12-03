import { router } from "expo-router";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "@/components/icon";
import { colors, radius, shadow, space, type } from "@/constants/theme";
import { useFollows } from "@/lib/follows";
import { CATEGORY_BY_ID, IMPACT_LABEL, categoryColor, type Node } from "@/lib/stanford-index";

export const openUrl = (url: string) => Linking.openURL(url).catch(() => {});

export function CategoryDot({ id, label = true }: { id: string; label?: boolean }) {
  return (
    <View style={styles.catRow}>
      <View style={[styles.dot, { backgroundColor: categoryColor(id) }]} />
      {label ? <Text style={[styles.catText, { color: categoryColor(id) }]}>{CATEGORY_BY_ID.get(id)?.label ?? id}</Text> : null}
    </View>
  );
}

export function ImpactPill({ tag }: { tag: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillText}>{IMPACT_LABEL.get(tag) ?? tag}</Text>
    </View>
  );
}

export function SmallAction({ icon, label, onPress, active }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, active && styles.actionActive, pressed && { opacity: 0.7 }]}
    >
      <Icon name={icon} size={14} color={active ? colors.white : colors.ink} />
      <Text style={[styles.actionText, active && { color: colors.white }]}>{label}</Text>
    </Pressable>
  );
}

export function NodeActions({ node }: { node: Node }) {
  const follows = useFollows();
  const following = follows.isFollowing(node.id);
  return (
    <View style={styles.actions}>
      <SmallAction icon="external-link" label="Visit" onPress={() => openUrl(node.url)} />
      <SmallAction icon={following ? "check" : "plus"} label={following ? "Following" : "Follow"} active={following} onPress={() => follows.toggle(node.id)} />
      <SmallAction icon="sparkles" label="Connections" onPress={() => router.push({ pathname: "/explore", params: { focus: node.id } } as never)} />
      {node.place ? <SmallAction icon="map-pin" label="On map" onPress={() => router.push({ pathname: "/map", params: { focus: node.id } } as never)} /> : null}
    </View>
  );
}

/** A resource with the reasons it was suggested. Every reason is a real field of the indexed page. */
export function ResourceCard({ node, why }: { node: Node; why?: string[] }) {
  const parent = node.kind === "resource" ? node.host : node.host;
  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <CategoryDot id={node.category} />
        <Text style={styles.host} numberOfLines={1}>
          {parent}
        </Text>
      </View>
      <Text style={styles.title}>{node.name}</Text>
      {node.description ? (
        <Text style={styles.desc} numberOfLines={3}>
          {node.description}
        </Text>
      ) : null}
      {why?.length ? (
        <View style={styles.why}>
          {why.slice(0, 3).map((w, i) => (
            <View key={i} style={styles.whyRow}>
              <Text style={styles.whyMark}>Why</Text>
              <Text style={styles.whyText}>{w}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {node.impact.length ? (
        <View style={styles.pills}>
          {node.impact.slice(0, 5).map((i) => (
            <ImpactPill key={i.tag} tag={i.tag} />
          ))}
        </View>
      ) : null}
      {node.place ? (
        <Text style={styles.meta}>
          <Icon name="map-pin" size={12} color={colors.muted} /> {node.place.name}
        </Text>
      ) : null}
      <NodeActions node={node} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: space.sm, ...shadow.card },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  catRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  catText: { ...type.tag, fontWeight: "600" },
  host: { ...type.tag, color: colors.subtle, flexShrink: 1 },
  title: { ...type.cardTitle, color: colors.ink, fontSize: 16 },
  desc: { ...type.meta, color: colors.muted },
  why: { gap: 6, backgroundColor: colors.bg, borderRadius: radius.sm, padding: space.md },
  whyRow: { flexDirection: "row", gap: space.sm, alignItems: "flex-start" },
  whyMark: { ...type.tag, color: colors.brand, fontWeight: "600", width: 30 },
  whyText: { ...type.meta, color: colors.ink, flex: 1 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.greenSoft },
  pillText: { ...type.tag, color: colors.green, fontWeight: "500" },
  meta: { ...type.tag, color: colors.muted },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 2 },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  actionActive: { backgroundColor: colors.green, borderColor: colors.green },
  actionText: { ...type.tag, color: colors.ink, fontWeight: "500" },
});
