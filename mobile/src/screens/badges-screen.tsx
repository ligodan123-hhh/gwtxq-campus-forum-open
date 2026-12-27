import { AppIcon } from "@/components/AppIcon";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useMemo, useState, useEffect } from "react";
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BadgeIcon } from "@/components/badge-icon";
import { isDisplayableBadge, isEarnedGrowthBadge } from "@/lib/badge-summary";
import { toast } from "@/components/feedback";
import { Toast } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/states";
import { useAuth } from "@/auth/auth-context";
import { useMyBadges, useMyGrowth, useSaveShowcase } from "@/hooks/queries";
import type { RootStackParamList } from "@/navigation/types";
import {
  BADGE_GROUPS,
  lifecycleLabel,
} from "@/lib/badge-assets";
import {
  accents,
  elevation,
  fontSize,
  lineHeight,
  radius,
  spacing,
} from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { BadgeView, ShowcaseSlotInput } from "@/api/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

type TabKey = "overview" | "wall" | "permissions";
const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "overview", label: "概览" },
  { key: "wall", label: "徽章墙" },
  { key: "permissions", label: "权限" },
];

export function BadgesScreen() {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();
  const [tab, setTab] = useState<TabKey>("overview");

  return (
    <View style={styles.flex}>
      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {tab === "overview" ? <OverviewPane /> : null}
      {tab === "wall" ? <WallPane /> : null}
      {tab === "permissions" ? <PermissionsPane /> : null}
      <View style={{ height: insets.bottom }} />
    </View>
  );
}

/* --------------------------------------------------------------- Overview */

function OverviewPane() {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();
  const navigation = useNavigation<Nav>();
  const { session } = useAuth();
  const badges = useMyBadges();
  const growth = useMyGrowth();
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState<{ visible: boolean; message: string }>({
    visible: false,
    message: "",
  });

  const items = badges.data?.items ?? [];
  const summary = growth.data?.summary ?? badges.data?.growth;

  const growthItems = items.filter(isDisplayableBadge);
  const earned = growthItems.filter(isEarnedGrowthBadge);
  const ongoing = growthItems.filter((b) => !b.earned && b.nextTier);
  const primaryGoal = [...ongoing].sort(
    (a, b) => (b.progress > 0 ? 1 : 0) - (a.progress > 0 ? 1 : 0) || b.percent - a.percent,
  )[0];

  const recent = useMemo(
    () =>
      growthItems
        .filter((b) => b.unlockedAt && b.unlockedAt.length)
        .flatMap((b) => (b.unlockedAt ?? []).map((u) => ({ badge: b, at: u.at, level: u.level })))
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .slice(0, 3),
    [growthItems],
  );

  const showcaseSlots = buildShowcase(items, badges.data?.showcase);
  const campusUnverified =
    session?.authenticated && session.user.campusAccessStatus !== "approved";

  return (
    <View style={styles.flex}>
    <ScrollView
      style={styles.flex}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}
      refreshControl={
        <RefreshControl
          refreshing={badges.isRefetching || growth.isRefetching}
          onRefresh={() => {
            void badges.refetch();
            void growth.refetch();
          }}
          tintColor={colors.brand}
        />
      }
    >
      {summary ? (
        <View style={styles.growthCard}>
          <View style={styles.growthHead}>
            <Text style={styles.growthStage}>{summary.stage}</Text>
            <Text style={styles.growthScore}>{summary.score} 成长值</Text>
          </View>
          {summary.nextThreshold ? (
            <>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${Math.min(
                        100,
                        Math.round(((summary.score ?? 0) / summary.nextThreshold) * 100),
                      )}%`,
                    },
                  ]}
                />
              </View>
              <Text style={styles.growthHint}>
                {summary.nextStage
                  ? `距「${summary.nextStage}」还差 ${summary.remaining ?? 0} 成长值`
                  : "当前已达最高阶段"}
              </Text>
            </>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="查看成长记录"
            onPress={() => navigation.navigate("GrowthRecords")}
            style={styles.growthRecordsLink}
          >
            <Text style={styles.growthRecordsText}>成长记录</Text>
            <AppIcon name="chevron-forward" size={14} color={colors.brandInk} />
          </Pressable>
        </View>
      ) : null}

      {/* Showcase cabinet */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.cardTitle}>我的展示</Text>
            <Text style={styles.cardSub}>主页展示三枚徽章，第 1 枚为主徽章</Text>
          </View>
          <Pressable style={styles.editBtn} onPress={() => setEditing(true)}>
            <AppIcon name="create-outline" size={14} color={colors.brandInk} />
            <Text style={styles.editBtnText}>编辑</Text>
          </Pressable>
        </View>
        <View style={styles.showcaseRow}>
          {showcaseSlots.map((slot) => (
            <View key={slot.slot} style={styles.showcaseCell}>
              {slot.item ? (
                <Pressable
                  onPress={() =>
                    navigation.navigate("BadgeDetail", { badgeId: slot.item!.definition.id })
                  }
                >
                  <BadgeIcon
                    badgeId={slot.item.definition.id}
                    name={slot.item.definition.name}
                    motif={slot.item.definition.icon}
                    lifecycle="active"
                    size={64}
                    level={slot.item.level}
                    showLevel
                  />
                </Pressable>
              ) : (
                <View style={[styles.emptyMedal, { borderColor: colors.border }]}>
                  <AppIcon name="add" size={22} color={colors.textTertiary} />
                </View>
              )}
              <Text style={styles.showcaseName} numberOfLines={2}>
                {slot.item ? slot.item.definition.name : "待选择"}
              </Text>
              <Text style={styles.showcaseTag}>
                {slot.slot === 1 ? "主徽章" : `展示位 ${slot.slot}`}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* Primary goal */}
      <Text style={styles.sectionTitle}>最近目标</Text>
      {primaryGoal ? (
        <Pressable
          style={styles.goalCard}
          onPress={() =>
            navigation.navigate("BadgeDetail", { badgeId: primaryGoal.definition.id })
          }
        >
          <BadgeIcon
            badgeId={primaryGoal.definition.id}
            name={primaryGoal.definition.name}
            motif={primaryGoal.definition.icon}
            lifecycle="progress"
            size={56}
          />
          <View style={styles.goalBody}>
            <Text style={styles.goalName}>{primaryGoal.definition.name}</Text>
            <Text style={styles.goalDesc} numberOfLines={2}>
              {primaryGoal.definition.publicDescription || primaryGoal.definition.description || ""}
            </Text>
            <View style={styles.miniTrack}>
              <View style={[styles.miniFill, { width: `${Math.min(100, primaryGoal.percent)}%` }]} />
            </View>
            <Text style={styles.goalMeta}>
              {primaryGoal.progress}/{primaryGoal.nextTier?.threshold ?? primaryGoal.progress}{" "}
              {(primaryGoal.definition.unit as string) ?? "次"}
            </Text>
          </View>
          <AppIcon name="chevron-forward" size={18} color={colors.textTertiary} />
        </Pressable>
      ) : (
        <View style={styles.emptyNote}>当前成长路线都已完成，新的校园经历会继续记录在这里。</View>
      )}

      {/* Growth stats */}
      <View style={styles.statsRow}>
        <View style={styles.statCell}>
          <Text style={styles.statNum}>{earned.length}</Text>
          <Text style={styles.statLabel}>已获得</Text>
        </View>
        <View style={[styles.statCell, styles.statDivider]}>
          <Text style={styles.statNum}>{ongoing.length}</Text>
          <Text style={styles.statLabel}>进行中</Text>
        </View>
        <View style={[styles.statCell, styles.statDivider]}>
          <Text style={styles.statNum}>
            {items.filter((b) => b.definition.kind === "functional").length}
          </Text>
          <Text style={styles.statLabel}>功能凭证</Text>
        </View>
      </View>

      {/* Verification entry */}
      {campusUnverified ? (
        <Pressable style={styles.verifyCard} onPress={() => navigation.navigate("Verification")}>
          <AppIcon name="shield-checkmark-outline" size={22} color={colors.brandInk} />
          <View style={{ flex: 1 }}>
            <Text style={styles.verifyTitle}>校园身份认证</Text>
            <Text style={styles.verifySub}>认证增加可信度，不限制基础社区功能</Text>
          </View>
          <AppIcon name="chevron-forward" size={18} color={colors.textTertiary} />
        </Pressable>
      ) : null}

      {/* Recent unlocks */}
      <Text style={styles.sectionTitle}>最近获得</Text>
      {recent.length ? (
        <View style={styles.card}>
          {recent.map((r, i) => (
            <Pressable
              key={`${r.badge.definition.id}-${r.at}`}
              style={[styles.recentRow, i !== 0 && styles.rowBorder]}
              onPress={() =>
                navigation.navigate("BadgeDetail", { badgeId: r.badge.definition.id })
              }
            >
              <BadgeIcon
                badgeId={r.badge.definition.id}
                name={r.badge.definition.name}
                motif={r.badge.definition.icon}
                lifecycle="active"
                size={40}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.recentName}>{r.badge.definition.name}</Text>
                <Text style={styles.recentMeta}>
                  {r.badge.definition.kind === "growth" ? `解锁 Lv.${r.level}` : "首次获得"}
                </Text>
              </View>
              <Text style={styles.recentDate}>{formatMonthDay(r.at)}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.emptyNote}>完成一次真实互动后，解锁记录会出现在这里。</View>
      )}

    </ScrollView>
      <ShowcaseEditor
        open={editing}
        items={earned}
        slots={showcaseSlots}
        onClose={() => setEditing(false)}
        onSaved={() => setToast({ visible: true, message: "展示柜已保存" })}
      />
      <Toast
        visible={toast.visible}
        tone="success"
        message={toast.message}
        onDismiss={() => setToast({ visible: false, message: "" })}
      />
    </View>
  );
}

/* -------------------------------------------------------------- Wall pane */

function WallPane() {
  const colors = useColors();
  const styles = useStyles();
  const navigation = useNavigation<Nav>();
  const badges = useMyBadges();
  const [group, setGroup] = useState<string>("all");

  const all = badges.data?.items ?? [];
  const filtered = group === "all" ? all : all.filter((b) => b.definition.group === group);

  return (
    <View style={styles.flex}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterBar}
        contentContainerStyle={styles.filterRow}
      >
        {BADGE_GROUPS.map((g) => {
          const active = group === g.key;
          return (
            <Pressable
              key={g.key}
              onPress={() => setGroup(g.key)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{g.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }}
      >
        {badges.isLoading ? (
          <LoadingState label="正在加载徽章墙" />
        ) : badges.isError ? (
          <ErrorState message={(badges.error as Error).message} onRetry={() => void badges.refetch()} />
        ) : (
          <View style={styles.grid}>
            {filtered.map((b) => (
              <Pressable
                key={b.definition.id}
                style={styles.gridCell}
                onPress={() => navigation.navigate("BadgeDetail", { badgeId: b.definition.id })}
              >
                <BadgeIcon
                  badgeId={b.definition.id}
                  name={b.definition.name}
                  motif={b.definition.icon}
                  lifecycle={b.lifecycle}
                  size={56}
                  level={b.level}
                  showLevel
                />
                <Text style={styles.gridName} numberOfLines={2}>
                  {b.definition.name}
                </Text>
                <Text style={styles.gridState} numberOfLines={1}>
                  {b.earned
                    ? lifecycleLabel(b.lifecycle)
                    : b.progress > 0
                      ? `${b.progress}/${b.nextTier?.threshold ?? ""}`
                      : lifecycleLabel(b.lifecycle)}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/* --------------------------------------------------------- Permissions pane */

function PermissionsPane() {
  const colors = useColors();
  const styles = useStyles();
  const navigation = useNavigation<Nav>();
  const badges = useMyBadges();

  const functional = (badges.data?.items ?? []).filter((b) => b.definition.kind === "functional");

  return (
    <View style={styles.flex}>
    <ScrollView
      style={styles.flex}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }}
    >
      <Text style={styles.permIntro}>
        功能凭证类徽章解锁对应能力，完成任务即可获得；它只代表你拥有这项资格。
      </Text>
      {functional.length === 0 ? (
        <View style={styles.emptyNote}>暂无功能凭证。</View>
      ) : (
        <View style={styles.card}>
          {functional.map((b, i) => (
            <Pressable
              key={b.definition.id}
              style={[styles.permRow, i !== 0 && styles.rowBorder]}
              onPress={() => navigation.navigate("BadgeDetail", { badgeId: b.definition.id })}
            >
              <BadgeIcon
                badgeId={b.definition.id}
                name={b.definition.name}
                motif={b.definition.icon}
                lifecycle={b.lifecycle}
                size={44}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.permName}>{b.definition.name}</Text>
                <Text style={styles.permDesc} numberOfLines={2}>
                  {b.definition.publicDescription || b.definition.description || ""}
                </Text>
              </View>
              <View
                style={[
                  styles.permChip,
                  { backgroundColor: b.earned ? colors.successSoft : colors.surfaceMuted },
                ]}
              >
                <Text
                  style={[
                    styles.permChipText,
                    { color: b.earned ? colors.success : colors.textTertiary },
                  ]}
                >
                  {b.earned ? "已解锁" : "未解锁"}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------- Showcase editor */

function ShowcaseEditor({
  open,
  items,
  slots,
  onClose,
  onSaved,
}: {
  open: boolean;
  items: BadgeView[];
  slots: Array<{ slot: 1 | 2 | 3; item: BadgeView | null }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const save = useSaveShowcase();
  const [draft, setDraft] = useState<Array<BadgeView | null>>([
    slots[0]?.item ?? null,
    slots[1]?.item ?? null,
    slots[2]?.item ?? null,
  ]);
  const [selectedSlot, setSelectedSlot] = useState(0);

  // Re-seed the draft whenever the sheet is (re)opened.
  useEffect(() => {
    if (open) {
      setDraft([slots[0]?.item ?? null, slots[1]?.item ?? null, slots[2]?.item ?? null]);
      setSelectedSlot(0);
    }
  }, [open]);

  const choose = (badge: BadgeView) => {
    setDraft((cur) => {
      const next = [...cur];
      const existing = next.findIndex((e) => e?.definition.id === badge.definition.id);
      if (existing >= 0 && existing !== selectedSlot) {
        [next[existing], next[selectedSlot]] = [next[selectedSlot], next[existing]];
      } else {
        next[selectedSlot] = badge;
      }
      return next;
    });
  };

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target > 2) return;
    setDraft((cur) => {
      const next = [...cur];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setSelectedSlot(target);
  };

  const submit = async () => {
    const payload: ShowcaseSlotInput[] = [0, 1, 2].map((i) => ({
      slot: (i + 1) as 1 | 2 | 3,
      badgeId: draft[i]?.definition.id ?? null,
    }));
    try {
      await save.mutateAsync(payload);
      onSaved();
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>编辑徽章展示</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <AppIcon name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>
          <Text style={styles.sheetSub}>第 1 位是主徽章；左右箭头可排序，也可清空。</Text>

          <View style={styles.editSlots}>
            {draft.map((item, i) => (
              <Pressable
                key={`${item?.definition.id ?? "empty"}-${i}`}
                style={[styles.editSlot, selectedSlot === i && { borderColor: colors.brand }]}
                onPress={() => setSelectedSlot(i)}
              >
                {item ? (
                  <BadgeIcon
                    badgeId={item.definition.id}
                    name={item.definition.name}
                    motif={item.definition.icon}
                    lifecycle="active"
                    size={52}
                  />
                ) : (
                  <View style={styles.emptyMedal}>
                    <AppIcon name="add" size={20} color={colors.textTertiary} />
                  </View>
                )}
                <Text style={styles.showcaseName} numberOfLines={1}>
                  {item ? item.definition.name : "空"}
                </Text>
                <Text style={styles.showcaseTag}>{i === 0 ? "主徽章" : `展示位 ${i + 1}`}</Text>
                <View style={styles.slotControls}>
                  <Pressable onPress={() => move(i, -1)} disabled={i === 0} hitSlop={6}>
                    <AppIcon
                      name="chevron-back"
                      size={16}
                      color={i === 0 ? colors.textTertiary : colors.textSecondary}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => setDraft((c) => c.map((e, idx) => (idx === i ? null : e)))}
                    disabled={!item}
                    hitSlop={6}
                  >
                    <AppIcon
                      name="close-circle"
                      size={16}
                      color={!item ? colors.textTertiary : colors.danger}
                    />
                  </Pressable>
                  <Pressable onPress={() => move(i, 1)} disabled={i === 2} hitSlop={6}>
                    <AppIcon
                      name="chevron-forward"
                      size={16}
                      color={i === 2 ? colors.textTertiary : colors.textSecondary}
                    />
                  </Pressable>
                </View>
              </Pressable>
            ))}
          </View>

          <Text style={styles.pickTitle}>
            选择展示位 {selectedSlot + 1}（只显示已获得、可公开的徽章）
          </Text>
          <ScrollView style={{ maxHeight: 260 }}>
            <View style={styles.pickGrid}>
              {items.length === 0 ? (
                <Text style={styles.emptyNote}>还没有可展示的徽章。</Text>
              ) : (
                items.map((b) => {
                  const chosen = draft.some((e) => e?.definition.id === b.definition.id);
                  return (
                    <Pressable
                      key={b.definition.id}
                      style={[styles.pickItem, chosen && { borderColor: colors.brand }]}
                      onPress={() => choose(b)}
                    >
                      <BadgeIcon
                        badgeId={b.definition.id}
                        name={b.definition.name}
                        motif={b.definition.icon}
                        lifecycle="active"
                        size={36}
                      />
                      <Text style={styles.pickText} numberOfLines={1}>
                        {b.definition.name}
                      </Text>
                      {chosen ? (
                        <AppIcon name="checkmark-circle" size={14} color={colors.brand} />
                      ) : null}
                    </Pressable>
                  );
                })
              )}
            </View>
          </ScrollView>

          <Pressable
            style={[styles.saveBtn, save.isPending && { opacity: 0.6 }]}
            disabled={save.isPending}
            onPress={submit}
          >
            <Text style={styles.saveBtnText}>保存展示</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/* ---------------------------------------------------------------- helpers */

function buildShowcase(
  items: BadgeView[],
  raw: Array<{ slot: number; badgeId: string }> | undefined,
): Array<{ slot: 1 | 2 | 3; item: BadgeView | null }> {
  const byId = new Map(items.map((b) => [b.definition.id, b]));
  return ([1, 2, 3] as const).map((slot) => {
    const row = raw?.find((r) => r.slot === slot);
    const candidate = row ? byId.get(row.badgeId) ?? null : null;
    const item = candidate && isEarnedGrowthBadge(candidate) ? candidate : null;
    return { slot, item };
  });
}

function formatMonthDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    flex: { flex: 1, backgroundColor: colors.background },
    tabBar: {
      flexDirection: "row",
      marginHorizontal: spacing.lg,
      marginTop: spacing.sm,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.chipBarOuter,
      padding: 5,
      gap: 4,
    },
    tabBtn: {
      flex: 1,
      height: 40,
      borderRadius: radius.chipBarInner,
      alignItems: "center",
      justifyContent: "center",
    },
    tabBtnActive: { backgroundColor: colors.brand, ...elevation.sm },
    tabText: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.textSecondary },
    tabTextActive: { color: colors.textInverse },

    growthCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      marginTop: spacing.md,
      marginBottom: spacing.md,
    },
    growthHead: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
    growthStage: { fontSize: fontSize.h2, fontWeight: "800", color: colors.brandInk },
    growthScore: { fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "700" },
    track: { marginTop: spacing.sm, height: 8, borderRadius: radius.full, backgroundColor: colors.surfaceMuted, overflow: "hidden" },
    fill: { height: "100%", backgroundColor: colors.brand, borderRadius: radius.full },
    growthHint: { marginTop: spacing.xs, fontSize: fontSize.caption, color: colors.textSecondary },
    growthRecordsLink: {
      marginTop: spacing.sm,
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      alignSelf: "flex-start",
    },
    growthRecordsText: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.brandInk },

    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      marginBottom: spacing.md,
    },
    rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
    cardTitle: { fontSize: fontSize.body, fontWeight: "800", color: colors.text },
    cardSub: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
    editBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      backgroundColor: colors.brandSoft,
      paddingHorizontal: spacing.sm,
      paddingVertical: 5,
      borderRadius: radius.md,
    },
    editBtnText: { fontSize: fontSize.caption, fontWeight: "700", color: colors.brandInk },
    showcaseRow: { flexDirection: "row", marginTop: spacing.md, gap: spacing.sm },
    showcaseCell: { flex: 1, alignItems: "center", gap: 4 },
    showcaseName: { fontSize: fontSize.caption, fontWeight: "700", color: colors.text, textAlign: "center" },
    showcaseTag: { fontSize: fontSize.badge, color: colors.textTertiary },
    emptyMedal: {
      width: 64,
      height: 64,
      borderRadius: 20,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },

    sectionTitle: {
      fontSize: fontSize.body,
      fontWeight: "800",
      color: colors.text,
      marginTop: spacing.sm,
      marginBottom: spacing.sm,
      marginLeft: spacing.xs,
    },
    goalCard: {
      flexDirection: "row",
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      alignItems: "center",
    },
    goalBody: { flex: 1, gap: 4 },
    goalName: { fontSize: fontSize.body, fontWeight: "800", color: colors.text },
    goalDesc: { fontSize: fontSize.caption, color: colors.textSecondary, lineHeight: lineHeight.caption },
    miniTrack: { height: 5, borderRadius: radius.full, backgroundColor: colors.surfaceMuted, overflow: "hidden" },
    miniFill: { height: "100%", backgroundColor: colors.brand, borderRadius: radius.full },
    goalMeta: { fontSize: fontSize.badge, color: colors.brandInk, fontWeight: "700" },

    statsRow: {
      flexDirection: "row",
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: spacing.md,
      marginVertical: spacing.md,
    },
    statCell: { flex: 1, alignItems: "center" },
    statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.borderSoft },
    statNum: { fontSize: fontSize.h2, fontWeight: "800", color: colors.brandInk },
    statLabel: { fontSize: fontSize.caption, color: colors.textSecondary },

    verifyCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      marginBottom: spacing.md,
    },
    verifyTitle: { fontSize: fontSize.body, fontWeight: "800", color: colors.text },
    verifySub: { fontSize: fontSize.caption, color: colors.textSecondary, marginTop: 2 },

    recentRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    recentName: { fontSize: fontSize.body, fontWeight: "700", color: colors.text },
    recentMeta: { fontSize: fontSize.caption, color: colors.textSecondary, marginTop: 1 },
    recentDate: { fontSize: fontSize.caption, fontWeight: "700", color: colors.brandInk },
    emptyNote: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      borderStyle: "dashed",
      padding: spacing.lg,
      fontSize: fontSize.caption,
      color: colors.textSecondary,
      textAlign: "center",
    },

    filterBar: { height: 46, flexGrow: 0, flexShrink: 0 },
    filterRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.sm, alignItems: "center" },
    chip: {
      height: 32,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
    chipText: { fontSize: fontSize.caption, fontWeight: "700", color: colors.textSecondary },
    chipTextActive: { color: colors.textInverse },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
    gridCell: {
      width: "30%",
      alignItems: "center",
      gap: 4,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: spacing.md,
    },
    gridName: { fontSize: fontSize.caption, fontWeight: "700", color: colors.text, textAlign: "center" },
    gridState: { fontSize: fontSize.badge, color: colors.textTertiary },

    permIntro: { fontSize: fontSize.caption, color: colors.textSecondary, marginBottom: spacing.sm, lineHeight: lineHeight.caption },
    permRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md },
    permName: { fontSize: fontSize.body, fontWeight: "700", color: colors.text },
    permDesc: { fontSize: fontSize.caption, color: colors.textSecondary, marginTop: 1, lineHeight: lineHeight.caption },
    permChip: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
    permChipText: { fontSize: fontSize.badge, fontWeight: "700" },

    sheetBackdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: "flex-end" },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xxl,
      borderTopRightRadius: radius.xxl,
      padding: spacing.lg,
      paddingBottom: spacing.xl,
      maxHeight: "88%",
    },
    sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    sheetTitle: { fontSize: fontSize.titleLg, fontWeight: "800", color: colors.text },
    sheetSub: { fontSize: fontSize.caption, color: colors.textSecondary, marginTop: 4 },
    editSlots: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
    editSlot: {
      flex: 1,
      alignItems: "center",
      gap: 4,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.lg,
      borderWidth: 1.5,
      borderColor: colors.border,
      padding: spacing.sm,
    },
    slotControls: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 2 },
    pickTitle: { fontSize: fontSize.caption, fontWeight: "700", color: colors.text, marginTop: spacing.md, marginBottom: spacing.sm },
    pickGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    pickItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      width: "47%",
      padding: spacing.sm,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    pickText: { flex: 1, fontSize: fontSize.caption, fontWeight: "600", color: colors.text },
    saveBtn: {
      marginTop: spacing.md,
      height: 48,
      borderRadius: radius.lg,
      backgroundColor: colors.brand,
      alignItems: "center",
      justifyContent: "center",
    },
    saveBtnText: { color: colors.textInverse, fontSize: fontSize.body, fontWeight: "800" },
  });
}
