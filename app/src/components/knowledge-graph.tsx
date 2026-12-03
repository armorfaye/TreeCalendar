import { Text, View } from "react-native";

import { colors, type } from "@/constants/theme";
import type { GraphProps } from "./knowledge-graph.web";

/** The interactive graph is canvas-based and runs on web; native shows the side panel and word cloud only. */
export function KnowledgeGraph({ height }: GraphProps) {
  return (
    <View style={{ height: Math.min(height, 120), alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.surface }}>
      <Text style={[type.meta, { color: colors.muted, textAlign: "center", padding: 16 }]}>
        The interactive graph runs in the web app for now. Search below to browse the same resources.
      </Text>
    </View>
  );
}
export type { GraphProps };
