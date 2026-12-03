import Svg, { Circle, Rect } from "react-native-svg";

import { colors } from "@/constants/theme";

/**
 * Canopy's mark: a white tree (a rounded crown of four circles, trunk and ground line) on a
 * cardinal tile. scripts/make_logo_png.py draws the same 32-unit geometry into the favicon,
 * app icon and splash image, so change both together.
 */
export function Logo({ size = 28, color = colors.brand }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessibilityLabel="Canopy logo">
      <Rect x="0" y="0" width="32" height="32" rx="8" fill={color} />
      <Circle cx="10.5" cy="14.5" r="5.5" fill="#FFFFFF" />
      <Circle cx="16" cy="10.5" r="7" fill="#FFFFFF" />
      <Circle cx="21.5" cy="14.5" r="5.5" fill="#FFFFFF" />
      <Circle cx="16" cy="15.5" r="6" fill="#FFFFFF" />
      <Rect x="14.7" y="17" width="2.6" height="9" rx="1" fill="#FFFFFF" />
      <Rect x="9" y="25.4" width="14" height="1.6" rx="0.8" fill="#FFFFFF" />
    </Svg>
  );
}
