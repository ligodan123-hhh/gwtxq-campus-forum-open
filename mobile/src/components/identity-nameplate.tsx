import { AppIcon } from "@/components/AppIcon";
import { Text, View } from "react-native";

import type { AuthorViewModel } from "@/api/types";
import { BadgeIcon } from "@/components/badge-icon";
import { IdentitySeal } from "@/components/identity-seal";
import { fontSize, lineHeight, radius } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * Compact identity nameplate rendered right after a nickname (W8).
 *
 * Public marks follow the website's identity-claim and badge rules.
 */
export function IdentityNameplate({ author, compact = false }: { author: Partial<AuthorViewModel>; compact?: boolean }) {
  const colors = useColors();
  const role = author.communityRole;
  const isOrg = author.subjectType === "organization";
  const verified = author.identityMark?.status === "verified";
  const designations = author.designations ?? [];
  const official = designations.includes("platform_official");
  const creator = !official && designations.includes("verified_creator");
  const institution = !official && !creator && designations.includes("campus_institution");

  if ((!role || compact) && !verified && !author.primaryBadge && !official && !creator && !institution) return null;

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginLeft: 4 }}>
      {official ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 3,
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: radius.pill,
            backgroundColor: colors.brand,
          }}
          accessibilityLabel="平台官方"
        >
          <AppIcon name="shield-checkmark" size={10} color={colors.textInverse} />
          <Text
            style={{ fontSize: fontSize.badge, lineHeight: lineHeight.badge, fontWeight: "800", color: colors.textInverse }}
            numberOfLines={1}
          >
            平台官方
          </Text>
        </View>
      ) : null}
      {creator || institution ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: radius.pill,
            borderWidth: 1,
            borderColor: colors.brandSoft,
            backgroundColor: colors.surface,
          }}
          accessibilityLabel={creator ? "认证创作者" : "校园机构认证"}
        >
          <Text
            style={{ fontSize: fontSize.badge, lineHeight: lineHeight.badge, fontWeight: "700", color: colors.brandInk }}
            numberOfLines={1}
          >
            {creator ? "认证创作者" : "校园机构"}
          </Text>
        </View>
      ) : null}
      {verified ? <IdentitySeal identity={author.identityMark} size={17} /> : null}
      {author.primaryBadge ? (
        <BadgeIcon badgeId={author.primaryBadge.id} name={author.primaryBadge.name} size={18} />
      ) : null}
      {role && !compact ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            paddingHorizontal: 5,
            paddingVertical: 1,
            borderRadius: radius.sm,
            backgroundColor: isOrg ? colors.accentRoseBg : colors.brandSoft,
          }}
        >
          <AppIcon
            name={isOrg ? "people" : "sparkles"}
            size={10}
            color={isOrg ? colors.accentRoseFg : colors.brandInk}
          />
          <Text
            style={{
              fontSize: fontSize.badge,
              lineHeight: lineHeight.badge,
              fontWeight: "800",
              color: isOrg ? colors.accentRoseFg : colors.brandInk,
            }}
            numberOfLines={1}
          >
            {role.label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
