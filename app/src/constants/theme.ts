import { Platform, type TextStyle } from "react-native";

import type { Category } from "@/convex/lib/categories";

/**
 * Light theme: white pages, warm-neutral ink and hairlines (as on notion.com), Stanford cardinal
 * as the one accent, Palo Alto green for "good news" states (as Nextdoor uses its green).
 */
const light = {
  brand: "#8C1515",
  brandInk: "#820000",
  brandSoft: "rgba(140, 21, 21, 0.07)",
  gold: "#B26F16",
  goldSoft: "rgba(178, 111, 22, 0.1)",
  green: "#175E54",
  greenSoft: "rgba(23, 94, 84, 0.08)",
  ink: "#2E2D29",
  muted: "#6B6A66",
  subtle: "#9B9A97",
  bg: "#FFFFFF",
  surface: "#FFFFFF",
  secondary: "rgba(55, 53, 47, 0.06)",
  line: "rgba(55, 53, 47, 0.1)",
  lineStrong: "rgba(55, 53, 47, 0.18)",
  danger: "#C7332F",
  success: "#1F9D3A",
  white: "#FFFFFF",
};

export type Palette = typeof light;

const dark: Palette = {
  brand: "#E04F4F",
  brandInk: "#F07070",
  brandSoft: "rgba(224, 79, 79, 0.16)",
  gold: "#F2B33D",
  goldSoft: "rgba(242, 179, 61, 0.14)",
  green: "#4FB3A3",
  greenSoft: "rgba(79, 179, 163, 0.16)",
  ink: "#F1F1F3",
  muted: "#A3A3A6",
  subtle: "#7C7C80",
  bg: "#121213",
  surface: "#1A1A1B",
  secondary: "rgba(255, 255, 255, 0.08)",
  line: "rgba(255, 255, 255, 0.1)",
  lineStrong: "rgba(255, 255, 255, 0.22)",
  danger: "#E5534B",
  success: "#3FB950",
  white: "#FFFFFF",
};

export const palettes = { light, dark };

export const colors = {
  ...light,
  card: light.surface,
  faint: light.line,
  accent: light.brand,
  accentSoft: light.brandSoft,
  money: light.gold,
  moneySoft: light.goldSoft,
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 };

export const layout = {
  screenPadding: 20,
  cardGap: 10,
  cardPadding: 14,
  tapTarget: 44,
  buttonHeight: 44,
  filterChipHeight: 34,
  interestChipHeight: 40,
  maxContentWidth: 720,
};

export const radius = { xs: 4, sm: 6, md: 8, lg: 10, pill: 999, tag: 4, button: 6, input: 6, card: 8 };

export const weight = { body: "400", medium: "500", title: "600" } as const satisfies Record<string, TextStyle["fontWeight"]>;

const tracking = (size: number) => size * -0.01;

/** Source Serif 4 for titles and Source Sans 3 for text on web (loaded in app/_layout.tsx); system fonts on phones. */
export const fonts = {
  serif: Platform.select({ web: "'Source Serif 4', Georgia, serif", default: undefined }),
  sans: Platform.select({ web: "'Source Sans 3', -apple-system, system-ui, sans-serif", default: undefined }),
};
const serif = fonts.serif ? { fontFamily: fonts.serif } : {};
const sans = fonts.sans ? { fontFamily: fonts.sans } : {};

export const type = {
  onboardingTitle: { ...serif, fontSize: 30, lineHeight: 36, fontWeight: weight.title, letterSpacing: tracking(30) },
  screenTitle: { ...serif, fontSize: 30, lineHeight: 36, fontWeight: weight.title, letterSpacing: tracking(30) },
  detailTitle: { ...serif, fontSize: 22, lineHeight: 28, fontWeight: weight.title, letterSpacing: tracking(22) },
  brand: { ...sans, fontSize: 17, lineHeight: 22, fontWeight: weight.title, letterSpacing: tracking(17) },
  cardTitle: { ...sans, fontSize: 16, lineHeight: 21, fontWeight: weight.title },
  body: { ...sans, fontSize: 16, lineHeight: 23, fontWeight: weight.body },
  bodyStrong: { ...sans, fontSize: 16, lineHeight: 23, fontWeight: weight.medium },
  meta: { ...sans, fontSize: 14, lineHeight: 20, fontWeight: weight.body },
  label: { ...sans, fontSize: 14, lineHeight: 19, fontWeight: weight.title },
  tag: { ...sans, fontSize: 13, lineHeight: 17, fontWeight: weight.body },
  tab: { ...sans, fontSize: 12, lineHeight: 14, fontWeight: weight.medium },
  numeric: { fontVariant: ["tabular-nums"] },
} as const satisfies Record<string, TextStyle>;

export const shadow = {
  /** Flat, hairline-bordered cards (no drop shadow). */
  card: {
    borderWidth: 1,
    borderColor: light.line,
  },
  plate: {
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 1,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
};

export const CATEGORY_COLORS: Record<Category, string> = {
  talk: "#007C92",
  workshop: "#B26F16",
  arts: "#E5641A",
  sports: "#8C1515",
  social: "#2F8A3E",
  career: "#A07553",
  wellness: "#0D8C7E",
  community: "#0588F0",
  other: light.muted,
};
