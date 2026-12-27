import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { badgeAssetUrl, type BadgeLifecycle } from "@/lib/badge-assets";
import { radius } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * One badge medallion for the native app (W8).
 *
 * Loads the website's badge artwork at the appropriate resolution.
 * When the network image
 * is unavailable it falls back to the definition's single-character motif so
 * the UI never breaks. Sizes:
 *  - xs 18  -> identity nameplate beside a nickname
 *  - sm 28  -> compact list rows
 *  - md 46  -> wall grid cells / detail header
 *  - lg 64  -> showcase cabinet
 */
export function BadgeIcon({
  badgeId,
  name,
  motif,
  lifecycle = "active",
  size = 46,
  level,
  showLevel = false,
}: {
  badgeId: string;
  name: string;
  /** Single-character motif from the definition, used as the image fallback. */
  motif?: string | null;
  lifecycle?: BadgeLifecycle | string;
  size?: number;
  level?: number;
  showLevel?: boolean;
}) {
  const colors = useColors();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const assetUrl = badgeAssetUrl(badgeId, size);
  const failed = failedUrl === assetUrl;

  const lc = (lifecycle || "active") as BadgeLifecycle;
  const locked = lc === "locked";
  const expired = lc === "expired" || lc === "revoked";
  const expiring = lc === "expiring";

  const bg = expired || locked ? colors.surfaceMuted : "transparent";

  const glyphColor = expired
    ? colors.textTertiary
    : locked
      ? colors.textTertiary
      : expiring
        ? colors.accentAmberFg
        : colors.brandInk;

  const motifChar = motif || name?.slice(0, 1) || "徽";

  return (
    <View
      accessible
      accessibilityLabel={`${name}徽章${level ? `，等级 ${level}` : ""}`}
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: size * 0.5,
          backgroundColor: bg,
          opacity: expired ? 0.55 : locked ? 0.55 : 1,
        },
      ]}
    >
      {failed ? (
        <Text style={{ color: glyphColor, fontWeight: "800", fontSize: size * 0.42 }}>
          {motifChar}
        </Text>
      ) : (
        <Image
          source={{ uri: assetUrl }}
          style={{ width: size, height: size }}
          contentFit="contain"
          cachePolicy="memory-disk"
          onError={() => setFailedUrl(assetUrl)}
        />
      )}
      {showLevel && level ? (
        <View
          style={[
            styles.levelPill,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.levelText, { color: colors.brandInk }]}>
            L{level}
          </Text>
        </View>
      ) : null}
      {expiring ? (
        <AppIcon
          name="time-outline"
          size={Math.max(10, size * 0.26)}
          color={colors.accentAmberFg}
          style={styles.corner}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  levelPill: {
    position: "absolute",
    bottom: -2,
    right: -4,
    minWidth: 18,
    height: 14,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  levelText: { fontSize: 9, fontWeight: "800", lineHeight: 11 },
  corner: { position: "absolute", top: -2, right: -2 },
});
