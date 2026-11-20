import { StyleSheet, View } from "react-native";

import { Chip } from "@/components/ui";
import { space } from "@/constants/theme";
import { INTERESTS } from "@/convex/lib/categories";

export function InterestPicker({ selected, onChange }: { selected: string[]; onChange: (next: string[]) => void }) {
  return (
    <View style={styles.wrap}>
      {INTERESTS.map((i) => (
        <Chip
          key={i.id}
          testID={`interest-${i.id}`}
          label={i.label}
          selected={selected.includes(i.id)}
          onPress={() => onChange(selected.includes(i.id) ? selected.filter((s) => s !== i.id) : [...selected, i.id])}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
