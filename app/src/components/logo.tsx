import { Image } from "expo-image";

/**
 * Canopy's logo, from the designed artwork (assets/images/logo-source.png).
 * scripts/make_logo_assets.py derives the files used here and the favicon / app icon.
 */
const MARK = require("@/assets/images/logo-mark.png");
const LOCKUP = require("@/assets/images/logo-lockup.png");
/** logo-lockup.png is 813 x 200. */
const LOCKUP_RATIO = 813 / 200;

/** The calendar-with-tree icon alone. */
export function Logo({ size = 28 }: { size?: number }) {
  return <Image source={MARK} style={{ width: size, height: size }} contentFit="contain" accessibilityLabel="Canopy" />;
}

/** Icon and "Canopy" wordmark together, `height` tall. */
export function LogoLockup({ height = 28 }: { height?: number }) {
  return <Image source={LOCKUP} style={{ width: Math.round(height * LOCKUP_RATIO), height }} contentFit="contain" accessibilityLabel="Canopy" />;
}
