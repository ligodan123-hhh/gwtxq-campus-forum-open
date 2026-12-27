import { AppIcon } from "@/components/AppIcon";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BadgeIcon } from "@/components/badge-icon";
import { EmptyState, LoadingState } from "@/components/states";
import { useMyBadges } from "@/hooks/queries";
import {
  badgeActionLabel,
  badgeActionRoute,
  lifecycleLabel,
} from "@/lib/badge-assets";
import type { RootStackParamList } from "@/navigation/types";
import { accents, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

type Nav = NativeStackNavigationProp<RootStackParamList>;
type DetailRoute = RouteProp<RootStackParamList, "BadgeDetail">;

/**
 * Badge detail (W8): big icon, rule, progress, action target, unlock /
 * revoked reasons. Data comes from the same /api/me/badges list, so this is a
 * thin, deterministic projection over one item.
 */
export function BadgeDetailScreen() {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<DetailRoute>();
  const badges = useMyBadges();

  const item = (badges.data?.items ?? []).find((b) => b.definition.id === params.badgeId);

  if (badges.isLoading) return <LoadingState label="正在加载徽章…" />;
  if (!item)
    return (
      <View style={styles.flex}>
        <EmptyState icon="ribbon-outline" title="徽章不存在" description="它可能已下线或被撤销。" />
      </View>
    );

  const d = item.definition;
  const lc = item.lifecycle;
  const earned = item.earned;
  const target = item.nextTier?.threshold ?? item.progress;
  const unit = d.unit ?? "次";
  const remaining = Math.max(0, target - item.progress);
  const action = badgeActionRoute(d.actionKind ?? "");
  const actionLabel = badgeActionLabel(d.actionKind ?? "");

  const openAction = () => {
    if (!action || earned) return;
    if (action.screen === "Compose") navigation.navigate("Compose");
    else if (action.screen === "Verification") navigation.navigate("Verification");
    else if (action.screen === "FeatureCircle")
      navigation.navigate("FeatureCircle", { featureType: action.featureType });
    else if (action.screen === "Home") (navigation as any).navigate("Tabs", { screen: "Home" });
    else if (action.screen === "Circles") (navigation as any).navigate("Tabs", { screen: "Circles" });
    else (navigation as any).navigate("Tabs", { screen: "Home" });
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}
    >
      {/* Hero */}
      <View style={styles.hero}>
        <BadgeIcon
          badgeId={d.id}
          name={d.name}
          motif={d.icon}
          lifecycle={lc}
          size={88}
          level={item.level}
          showLevel
        />
        <Text style={styles.name}>{d.name}</Text>
        <View style={styles.statusChip}>
          <Text style={styles.statusText}>{lifecycleLabel(lc)}</Text>
        </View>
        {item.level > 0 ? (
          <Text style={styles.levelLine}>当前阶段 Lv.{item.level}</Text>
        ) : null}
      </View>

      {/* Rule */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>如何获得</Text>
        <Text style={styles.ruleText}>
          {d.publicDescription || d.description || d.criteriaText || "完成真实校园经历后自动记录。"}
        </Text>
        {d.criteriaText ? (
          <Text style={styles.criteria}>条件：{d.criteriaText}</Text>
        ) : null}
      </View>

      {/* Progress */}
      <View style={styles.card}>
        <View style={styles.progressHead}>
          <Text style={styles.cardTitle}>当前进度</Text>
          <Text style={styles.progressNum}>
            {item.progress}/{target} {unit}
          </Text>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.min(100, item.percent)}%` }]} />
        </View>
        <Text style={styles.progressHint}>
          {earned
            ? item.nextTier
              ? `已达当前阶段，再 ${remaining} ${unit} 升级`
              : "已达到当前最高阶段"
            : remaining > 0
              ? `还差 ${remaining} ${unit} 解锁`
              : "即将解锁"}
        </Text>
      </View>

      {/* Not-counted / revoked reason */}
      {lc === "revoked" || lc === "expired" ? (
        <View style={[styles.card, styles.warnCard]}>
          <Text style={styles.cardTitle}>未计入原因</Text>
          <Text style={styles.warnText}>
            {item.revokedReason ||
              (lc === "expired"
                ? "该徽章有效期已结束。"
                : "当前有效贡献不足，重新满足条件后会自动恢复。")}
          </Text>
        </View>
      ) : null}

      {/* Action */}
      {action && !earned ? (
        <View style={styles.actionRow}>
          <AppIcon name="flash-outline" size={16} color={colors.brandInk} />
          <Text style={styles.actionHint}>完成以下动作会自动计入进度</Text>
        </View>
      ) : null}

      {action ? (
        <Pressable
          onPress={openAction}
          disabled={earned}
          style={({ pressed }) => [
            styles.cta,
            earned ? styles.ctaDisabled : {},
            pressed ? { opacity: 0.85 } : {},
          ]}
        >
          <Text style={[styles.ctaText, earned && { color: colors.textSecondary }]}>
            {earned ? "已获得，无需额外操作" : actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    flex: { flex: 1, backgroundColor: colors.background },
    container: { flex: 1, backgroundColor: colors.background },
    hero: { alignItems: "center", paddingVertical: spacing.xl, gap: spacing.sm },
    name: { fontSize: fontSize.h2, fontWeight: "800", color: colors.text, marginTop: spacing.sm },
    statusChip: {
      backgroundColor: accents.teal.soft,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 3,
    },
    statusText: { fontSize: fontSize.caption, fontWeight: "700", color: accents.teal.ink },
    levelLine: { fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "600" },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      marginBottom: spacing.md,
    },
    warnCard: { borderColor: colors.dangerSoft },
    cardTitle: { fontSize: fontSize.footnote, fontWeight: "800", color: colors.text, marginBottom: spacing.xs },
    ruleText: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.textSecondary },
    criteria: { marginTop: spacing.sm, fontSize: fontSize.caption, color: colors.textTertiary, lineHeight: lineHeight.caption },
    progressHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    progressNum: { fontSize: fontSize.caption, fontWeight: "800", color: colors.brandInk },
    track: {
      marginTop: spacing.sm,
      height: 8,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceMuted,
      overflow: "hidden",
    },
    fill: { height: "100%", backgroundColor: colors.brand, borderRadius: radius.full },
    progressHint: { marginTop: spacing.sm, fontSize: fontSize.caption, color: colors.textSecondary },
    warnText: { fontSize: fontSize.caption, color: colors.dangerInk, lineHeight: lineHeight.caption },
    actionRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.sm, marginBottom: spacing.xs },
    actionHint: { fontSize: fontSize.caption, color: colors.brandInk, fontWeight: "600" },
    cta: {
      marginTop: spacing.sm,
      height: 48,
      borderRadius: radius.lg,
      backgroundColor: colors.brand,
      alignItems: "center",
      justifyContent: "center",
    },
    ctaDisabled: { backgroundColor: colors.surfaceMuted },
    ctaText: { color: colors.textInverse, fontSize: fontSize.body, fontWeight: "700" },
  });
}
