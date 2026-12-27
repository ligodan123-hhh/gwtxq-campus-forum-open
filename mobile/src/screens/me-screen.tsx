import { AppIcon } from "@/components/AppIcon";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, type CompositeNavigationProp } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { useAuth } from "@/auth/auth-context";
import { Avatar, HeroBand, Stat } from "@/components/ui";
import { Image } from "expo-image";
import {
  buildWallColumns,
  ProfileWallCard,
} from "@/components/profile-wall";
import { BadgeIcon } from "@/components/badge-icon";
import { IdentitySeal } from "@/components/identity-seal";
import { DesignationPills } from "@/components/designation-pills";
import { isDisplayableBadge, isEarnedGrowthBadge } from "@/lib/badge-summary";
import {
  buildProfileSummary,
  ProfileDetailsCard,
} from "@/components/profile-details";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import {
  useCollection,
  useCreatorAnalytics,
  useMyBadges,
  useMyManagement,
  useMyProfile,
  useMyTasks,
  useProfilePosts,
} from "@/hooks/queries";
import { hapticSelection } from "@/lib/haptics";
import { formatGrade } from "@/lib/format-grade";
import { resolveMediaUrl } from "@/lib/media";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { TAB_BAR_CONTENT_PAD } from "@/components/floating-tab-bar";
import { useColors } from "@/theme/ThemeContext";
import { useFeedLayout } from "@/theme/FeedLayoutContext";
import { ComfortableFeedCard } from "@/components/home-feed";
import type { RootStackParamList, TabParamList } from "@/navigation/types";
import type { ContentViewModel } from "@/api/types";

type Nav = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

const TABS = [
  { key: "published", label: "我的发布", priv: null },
  { key: "saved", label: "我的收藏", priv: "仅自己可见" },
  { key: "liked", label: "我赞过的", priv: "仅自己可见" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Identity, stats and common actions first; custom covers and both feed layouts remain available. */
export function MeScreen() {
  const colors = useColors();
  const styles = useStyles();

  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const dimensions = useWindowDimensions();
  const queryClient = useQueryClient();
  const { session } = useAuth();

  const profile = useMyProfile();
  const myId = session?.user.id ?? "";
  const myPosts = useProfilePosts(myId);
  const savedCollection = useCollection("saved");
  const likedCollection = useCollection("liked");
  const badgesQuery = useMyBadges();
  const analyticsQuery = useCreatorAnalytics();
  const tasksQuery = useMyTasks();
  const managementQuery = useMyManagement();

  const [activeTab, setActiveTab] = useState<Tab>("published");
  const [showMore, setShowMore] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const nickname = profile.data?.nickname ?? session?.profile.nickname ?? "我";
  const initials = (nickname || "?").slice(0, 1);
  const handle = profile.data?.handle ?? session?.user.handle ?? "";
  const avatar = resolveMediaUrl(profile.data?.avatarUrl ?? session?.profile.avatarUrl ?? null);
  const coverUrl = resolveMediaUrl((profile.data as any)?.cover?.publicUrl ?? profile.data?.coverUrl ?? null);
  const stats = profile.data?.stats;
  const campusStatus = profile.data?.campusAccessStatus ?? session?.user.campusAccessStatus ?? "unverified";
  const isApproved = profile.data?.identityMark?.status === "verified";
  const totals = analyticsQuery.data?.totals;
  const collabTasks = tasksQuery.data?.items ?? [];
  const tasksNeedingAction = collabTasks.filter((x) => x.viewer?.needsAction).length;
  const canManage = managementQuery.data?.hasManagementAccess ?? false;

  // Campus line: prefer the ProfileViewModel's own college/major/year fields.
  const campusLine = useMemo(() => {
    const p = profile.data;
    if (!p) return undefined;
    const parts = [p.college, p.major, formatGrade(p.year)].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : undefined;
  }, [profile.data]);

  const summaryRows = useMemo(
    () => (profile.data ? buildProfileSummary(profile.data) : []),
    [profile.data],
  );

  const bio = profile.data?.bio ?? undefined;

  // Earned badges for the showcase cabinet: slots set by the owner, else top
  // earned. Each cell is tappable into BadgeDetail.
  const showcaseBadges = useMemo(() => {
    const items = (badgesQuery.data?.items ?? []).filter(
      (b) => isDisplayableBadge(b) && b.earned && b.lifecycle !== "expired" && b.lifecycle !== "revoked",
    );
    const slotted = items
      .filter((b) => b.slot && b.slot > 0)
      .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    const rest = items.filter((b) => !(b.slot && b.slot > 0));
    const ordered = [...slotted, ...rest];
    return Array.from({ length: 3 }, (_, i) => ordered[i] ?? null);
  }, [badgesQuery.data]);
  const earnedCount = useMemo(
    () => (badgesQuery.data?.items ?? []).filter(isEarnedGrowthBadge).length,
    [badgesQuery.data],
  );

  // Identity pill reflects campusAccessStatus semantics (approved / pending /
  // needs_changes / rejected / unverified), aligned with the web nameplate.
  const identityPill = useMemo(() => {
    if (isApproved) return { icon: "checkmark-circle" as const, label: profile.data?.identityMark?.label ?? "校园认证", tone: "ok" as const };
    switch (campusStatus) {
      case "pending":
        return { icon: "time-outline" as const, label: "认证审核中", tone: "warn" as const };
      case "needs_changes":
      case "rejected":
      case "revoked":
        return { icon: "alert-circle-outline" as const, label: "认证未通过", tone: "danger" as const };
      default:
        return { icon: "shield-checkmark-outline" as const, label: "完成校园认证", tone: "plain" as const };
    }
  }, [campusStatus, isApproved, profile.data?.identityMark?.label]);

  const openPost = useCallback(
    (post: ContentViewModel) =>
      navigation.navigate("PostDetail", { postId: post.contentId, preview: post }),
    [navigation],
  );

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["me"] });
    void queryClient.invalidateQueries({ queryKey: ["profile-posts"] });
    void queryClient.invalidateQueries({ queryKey: ["collection"] });
  }, [queryClient]);

  // --- sub-tab data ---
  const tabPosts: ContentViewModel[] | null =
    activeTab === "published"
      ? myPosts.data?.pages.flatMap((page) => page.items) ?? null
      : activeTab === "saved"
        ? savedCollection.data ?? null
        : likedCollection.data ?? null;
  const tabLoading =
    activeTab === "published"
      ? myPosts.isLoading
      : activeTab === "saved"
        ? savedCollection.isLoading
        : likedCollection.isLoading;
  const tabError =
    activeTab === "published"
      ? (myPosts.error as Error | null)
      : activeTab === "saved"
        ? (savedCollection.error as Error | null)
        : (likedCollection.error as Error | null);

  // --- wall columns ---
  const { layout } = useFeedLayout();
  const singleColumn = layout !== "waterfall";
  const sidePad = spacing.lg;
  const colGap = spacing.sm + 2;
  const cardWidth = (dimensions.width - sidePad * 2 - colGap) / 2;
  const wallPosts = tabPosts ?? [];
  const [leftCol, rightCol] = useMemo(
    () => buildWallColumns(wallPosts, cardWidth),
    [wallPosts, cardWidth],
  );

  const emptyText =
    activeTab === "saved"
      ? { title: "还没有收藏", desc: "看到喜欢的帖子，点一下收藏，方便以后回看。" }
      : activeTab === "liked"
        ? { title: "还没有赞过", desc: "你赞过的帖子会出现在这里。" }
        : { title: "还没有发布", desc: "从底部「发布」按钮写下第一件校园里的真实小事。" };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_PAD }}
    >
      {/* Keep account identity in the profile row, with settings always reachable. */}
      <View style={[styles.topNav, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.topCenter}>
          <Text style={styles.topName}>我的</Text>
        </View>
        <Pressable
          onPress={() => {
            hapticSelection();
            navigation.navigate("Settings");
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="进入设置"
          style={styles.topSide}
        >
          <AppIcon name="settings-outline" size={22} color={colors.text} />
        </Pressable>
      </View>

      {/* A cover only occupies space when the user has set one. */}
      {coverUrl ? <Pressable
        onPress={() => {
          hapticSelection();
          navigation.navigate("EditProfile");
        }}
        accessibilityRole="button"
        accessibilityLabel="更换封面"
      >
        <HeroBand height={156}>
          <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} cachePolicy="memory-disk" />
        </HeroBand>
      </Pressable> : null}

      <View style={[styles.profileCardWrap, coverUrl && styles.profileCardWithCover]}>
        <View style={styles.profileCard}>
          <View style={styles.pcHead}>
            <Pressable
              onPress={() => {
                hapticSelection();
                navigation.navigate("EditProfile");
              }}
              accessibilityRole="button"
              accessibilityLabel="更换头像"
            >
              <Avatar uri={avatar} initials={initials} size={64} />
              {isApproved ? (
                <View style={styles.avatarVerified}>
                  <IdentitySeal identity={profile.data?.identityMark} size={18} />
                </View>
              ) : null}
            </Pressable>
            <View style={styles.pcId}>
              <View style={styles.pcNameRow}>
                <Text style={styles.pcName} numberOfLines={2}>
                  {nickname}
                </Text>
                {isApproved ? (
                  <IdentitySeal identity={profile.data?.identityMark} size={18} />
                ) : null}
              </View>
              {handle ? (
                <Text style={styles.pcHandle} numberOfLines={1}>
                  @{handle}
                </Text>
              ) : null}
              {profile.data?.designations?.length ? (
                <View style={styles.pcDesignationRow}>
                  <DesignationPills designations={profile.data.designations} />
                </View>
              ) : null}
              <Pressable
                onPress={() => navigation.navigate("Verification")}
                style={[
                  styles.rolePill,
                  identityPill.tone === "ok" && styles.rolePillOk,
                  identityPill.tone === "warn" && styles.rolePillWarn,
                  identityPill.tone === "danger" && styles.rolePillDanger,
                  identityPill.tone === "plain" && styles.rolePillWarn,
                ]}
                accessibilityRole="button"
              >
                {isApproved ? <IdentitySeal identity={profile.data?.identityMark} size={14} /> : <AppIcon
                  name={identityPill.icon}
                  size={11}
                  color={
                    identityPill.tone === "ok"
                      ? colors.brandInk
                      : identityPill.tone === "danger"
                        ? colors.dangerInk
                        : colors.textSecondary
                  }
                />}
                <Text
                  style={[
                    styles.rolePillText,
                    identityPill.tone === "ok" && styles.rolePillTextOk,
                    identityPill.tone === "danger" && styles.rolePillTextDanger,
                    identityPill.tone !== "ok" && identityPill.tone !== "danger" && styles.rolePillTextWarn,
                  ]}
                  numberOfLines={1}
                >
                  {identityPill.label}
                </Text>
              </Pressable>
            </View>
          </View>

          {summaryRows.length > 0 ? (
            <View style={styles.summaryWrap}>
              {summaryRows.map((row) => (
                <View key={row.key} style={styles.summaryRow}>
                  <AppIcon name={row.icon} size={12} color={colors.textTertiary} />
                  <Text style={styles.summaryText} numberOfLines={1}>
                    {row.value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          {campusLine && summaryRows.length === 0 ? (
            <Text style={styles.pcCampus} numberOfLines={1}>
              {campusLine}
            </Text>
          ) : null}
          {bio ? (
            <Text style={styles.pcBio} numberOfLines={3}>
              {bio}
            </Text>
          ) : null}

          <View style={styles.pcActions}>
            <Pressable
              onPress={() => navigation.navigate("EditProfile")}
              style={({ pressed }) => [styles.editBtn, pressed && styles.btnPressed]}
              accessibilityRole="button"
            >
              <Text style={styles.editBtnText}>编辑资料</Text>
            </Pressable>
            <Pressable
              onPress={() => setShowDetails((v) => !v)}
              style={({ pressed }) => [styles.moreBtn, pressed && styles.btnPressed]}
              accessibilityRole="button"
              accessibilityState={{ expanded: showDetails }}
            >
              <Text style={styles.moreBtnText}>
                {showDetails ? "收起资料" : "更多资料"}
              </Text>
            </Pressable>
          </View>

        </View>
      </View>

      {/* Stat row. */}
      <View style={styles.statRow}>
        <View style={styles.statCell}>
          <Stat value={stats?.posts ?? 0} label="发布" onPress={() => navigation.navigate("MyContent")} />
        </View>
        <View style={[styles.statCell, styles.statCellDivider]}>
          <Stat
            value={stats?.following ?? 0}
            label="关注"
            onPress={() =>
              session ? navigation.navigate("Relationships", { userId: session.user.id, type: "following" }) : undefined
            }
          />
        </View>
        <View style={[styles.statCell, styles.statCellDivider]}>
          <Stat
            value={stats?.followers ?? 0}
            label="粉丝"
            onPress={() =>
              session ? navigation.navigate("Relationships", { userId: session.user.id, type: "followers" }) : undefined
            }
          />
        </View>
      </View>

      {showDetails && profile.data ? (
        <ProfileDetailsCard profile={profile.data} isOwner onEdit={() => navigation.navigate("EditProfile")} />
      ) : null}

      {/* Quick actions 2×2. */}
      <View style={styles.quickGrid}>
        <QuickCard
          icon="document-text-outline"
          tint="brand"
          title="内容管理"
          subtitle="发布、草稿与状态"
          onPress={() => navigation.navigate("MyContent")}
        />
        <QuickCard
          icon="checkbox-outline"
          tint="coral"
          title="任务中心"
          subtitle={tasksNeedingAction > 0 ? `${tasksNeedingAction} 项待查看` : `${collabTasks.length} 项记录`}
          badge={tasksNeedingAction}
          onPress={() => navigation.navigate("Tasks")}
        />
        <QuickCard
          icon="bar-chart-outline"
          tint="blue"
          title="创作者数据"
          subtitle={
            totals
              ? `获赞 ${totals.likes} · 评论 ${totals.comments} · 收藏 ${totals.saves}`
              : "内容表现一览"
          }
          onPress={() => navigation.navigate("CreatorAnalytics")}
        />
        <QuickCard
          icon="people-outline"
          tint="teal"
          title="管理我的圈子"
          subtitle="我创建与加入的圈子"
          onPress={() => navigation.navigate("MyCircles")}
        />
        <QuickCard
          icon="school-outline"
          tint="teal"
          title="同学校络"
          subtitle="按院系 / 专业认识同学"
          onPress={() => navigation.navigate("Network")}
        />
        <QuickCard
          icon="calendar-outline"
          tint="coral"
          title="线下活动"
          subtitle="报名中的校园活动与我的报名"
          onPress={() => navigation.navigate("Activities")}
        />
        {canManage ? (
          <QuickCard
            icon="shield-checkmark-outline"
            tint="blue"
            title="管理账号与圈子"
            subtitle={
              managementQuery.data?.primaryRoleLabel
                ? `${managementQuery.data.primaryRoleLabel} · ${managementQuery.data.scopes.length} 个范围`
                : "平台与圈子管理后台"
            }
            onPress={() => navigation.navigate("MyCircles")}
          />
        ) : null}
      </View>

      {/* Sub-tabs. */}
      <View style={styles.subTabs}>
        {TABS.map((t) => {
          const active = t.key === activeTab;
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                hapticSelection();
                setActiveTab(t.key);
              }}
              style={styles.subTab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.subTabLabel, active && styles.subTabLabelActive]}>
                {t.label}
              </Text>
              {t.priv ? <Text style={styles.subTabPriv}>{t.priv}</Text> : null}
              {active ? <View style={styles.subTabUnderline} /> : null}
            </Pressable>
          );
        })}
        {(activeTab === "saved" || activeTab === "liked") ? (
          <Pressable
            onPress={() => {
              hapticSelection();
              navigation.navigate("Collections", { kind: activeTab });
            }}
            style={styles.subTabFilter}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="筛选与管理收藏"
          >
            <AppIcon name="funnel-outline" size={16} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.growthSection}>
        <View style={styles.growthActions}>
          <Pressable
            onPress={() => setShowMore((value) => !value)}
            style={styles.growthToggle}
            accessibilityRole="button"
            accessibilityState={{ expanded: showMore }}
          >
            <Text style={styles.moreBtnText}>{showMore ? "收起展示柜" : `徽章展示柜 (${earnedCount})`}</Text>
            <AppIcon name={showMore ? "chevron-up" : "chevron-down"} size={14} color={colors.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate("Badges")}
            style={styles.showcaseEntry}
            accessibilityRole="button"
          >
            <Text style={styles.showcaseEntryText}>徽章册与成长等级</Text>
            <AppIcon name="chevron-forward" size={13} color={colors.textTertiary} />
          </Pressable>
        </View>
        {showMore ? (
          <View style={styles.showcaseWrap}>
            <View style={styles.showcaseRow}>
              {showcaseBadges.map((badge, index) => (
                <Pressable
                  key={badge ? badge.definition.id : `empty-${index}`}
                  onPress={() => badge && navigation.navigate("BadgeDetail", { badgeId: badge.definition.id })}
                  disabled={!badge}
                  style={styles.showcaseCell}
                  accessibilityRole={badge ? "button" : undefined}
                >
                  {badge ? (
                    <BadgeIcon
                      badgeId={badge.definition.id}
                      name={badge.definition.name}
                      motif={badge.definition.icon}
                      lifecycle={badge.lifecycle}
                      size={52}
                      level={badge.level}
                      showLevel
                    />
                  ) : <View style={styles.showcaseEmpty} />}
                  <Text style={styles.showcaseName} numberOfLines={2}>{badge ? badge.definition.name : "待展示"}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      {/* Wall grid. */}
      {tabLoading ? (
        <View style={styles.wallState}>
          <LoadingState label="正在加载你的内容" />
        </View>
      ) : tabError ? (
        <View style={styles.wallState}>
          <ErrorState message={tabError?.message} onRetry={refresh} />
        </View>
      ) : wallPosts.length === 0 ? (
        <View style={styles.wallState}>
          <EmptyState
            icon={
              activeTab === "saved"
                ? "bookmark-outline"
                : activeTab === "liked"
                  ? "heart-outline"
                  : "create-outline"
            }
            title={emptyText.title}
            description={emptyText.desc}
          />
        </View>
      ) : singleColumn ? (
        <View style={{ paddingHorizontal: sidePad }}>
          {wallPosts.map((p) => (
            <ComfortableFeedCard key={p.feedId} post={p} onPress={openPost} />
          ))}
        </View>
      ) : (
        <View style={[styles.wallRow, { paddingHorizontal: sidePad, gap: colGap }]}>
          <View style={styles.wallCol}>
            {leftCol.map((p) => (
              <ProfileWallCard key={p.feedId} post={p} width={cardWidth} onPress={openPost} />
            ))}
          </View>
          <View style={styles.wallCol}>
            {rightCol.map((p) => (
              <ProfileWallCard key={p.feedId} post={p} width={cardWidth} onPress={openPost} />
            ))}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

/* --------------------------------------------------------- Quick action card */

type TintName = "brand" | "coral" | "blue" | "teal";
function tints(c: ReturnType<typeof useColors>): Record<TintName, { tile: string; icon: string }> {
  return {
    brand: { tile: c.brandSoft, icon: c.brandInk },
    coral: { tile: c.dangerSoft, icon: c.dangerInk },
    blue: { tile: c.accentBlueBg, icon: c.accentBlueFg },
    teal: { tile: c.brandSoft, icon: c.brandInk },
  };
}

function QuickCard({
  icon,
  tint,
  title,
  subtitle,
  badge,
  onPress,
}: {
  icon: string;
  tint: TintName;
  title: string;
  subtitle?: string;
  badge?: number;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();

  const t = tints(colors)[tint];
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.quickCard, fontScale >= 1.3 && styles.quickCardLargeText, pressed && styles.quickCardPressed]}
      accessibilityRole="button"
    >
      <View style={[styles.quickIcon, { backgroundColor: t.tile }]}>
        <AppIcon name={icon} size={17} color={t.icon} />
      </View>
      <View style={styles.quickCopy}>
        <Text style={styles.quickTitle}>{title}</Text>
        <Text style={styles.quickSubtitle}>{subtitle}</Text>
      </View>
      {badge && badge > 0 ? (
        <View style={styles.quickBadge}>
          <Text style={styles.quickBadgeText}>{badge > 99 ? "99+" : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },

  /* top nav */
  topNav: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
    backgroundColor: colors.background,
  },
  topSide: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  topCenter: { flex: 1 },
  topName: {
    fontSize: fontSize.title,
    lineHeight: lineHeight.title,
    fontWeight: "800",
    color: colors.text,
  },
  /* profile card */
  profileCardWrap: {
    marginTop: spacing.xs,
    marginHorizontal: spacing.lg,
  },
  profileCardWithCover: { marginTop: -40 },
  profileCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.md,
    paddingBottom: spacing.sm,
  },
  pcHead: { flexDirection: "row", gap: spacing.md, alignItems: "center" },
  avatarVerified: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.brand,
    borderWidth: 2.5,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  pcId: { flex: 1, minWidth: 0 },
  pcNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  pcName: {
    flexShrink: 1,
    fontSize: fontSize.titleLg,
    lineHeight: lineHeight.titleLg,
    fontWeight: "800",
    color: colors.text,
  },
  pcHandle: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
  pcDesignationRow: { marginTop: 4, flexDirection: "row", flexWrap: "wrap" },
  rolePill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    minHeight: 44,
    maxWidth: "100%",
    marginTop: spacing.xxs,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  rolePillOk: { backgroundColor: colors.brandSoft },
  rolePillWarn: { backgroundColor: colors.surfaceMuted },
  rolePillDanger: { backgroundColor: colors.dangerSoft },
  rolePillText: { flexShrink: 1, fontSize: fontSize.badge, fontWeight: "700" },
  rolePillTextOk: { color: colors.brandInk },
  rolePillTextWarn: { color: colors.textSecondary },
  rolePillTextDanger: { color: colors.dangerInk },
  summaryWrap: { marginTop: spacing.sm, gap: 3 },
  summaryRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs + 2 },
  summaryText: { flexShrink: 1, fontSize: fontSize.caption, color: colors.textSecondary },
  pcCampus: {
    marginTop: spacing.md,
    fontSize: fontSize.caption,
    color: colors.textSecondary,
  },
  pcBio: {
    marginTop: spacing.xxs + 2,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption + 2,
    color: colors.textSecondary,
  },
  pcActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm },
  editBtn: {
    flex: 1,
    minWidth: 100,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  editBtnText: { color: colors.brandForeground, fontSize: fontSize.footnote, fontWeight: "700" },
  moreBtn: {
    flex: 1,
    minWidth: 100,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  moreBtnText: { color: colors.textSecondary, fontSize: fontSize.footnote, fontWeight: "600" },
  btnPressed: { opacity: 0.85 },
  growthSection: { marginHorizontal: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderSoft, paddingVertical: spacing.xxs },
  growthActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, alignItems: "center", justifyContent: "space-between" },
  growthToggle: { minHeight: 44, flexDirection: "row", gap: spacing.xs, alignItems: "center", paddingHorizontal: spacing.xs },
  showcaseWrap: { paddingVertical: spacing.sm },
  showcaseRow: { flexDirection: "row", gap: spacing.sm },
  showcaseCell: { flex: 1, alignItems: "center", gap: 4 },
  showcaseEmpty: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  showcaseName: { fontSize: fontSize.caption, fontWeight: "700", color: colors.text, textAlign: "center" },
  showcaseEntry: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.brandSoft,
  },
  showcaseEntryText: { fontSize: fontSize.caption, fontWeight: "700", color: colors.brandInk },

  /* stat row */
  statRow: {
    flexDirection: "row",
    marginHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSoft,
    paddingVertical: spacing.xxs,
  },
  statCell: {
    flex: 1,
  },
  statCellDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.borderSoft,
  },

  /* quick grid */
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xxs,
    marginTop: spacing.sm,
    marginHorizontal: spacing.lg,
  },
  quickCard: {
    flexBasis: "47.5%",
    flexGrow: 1,
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  quickCardLargeText: { flexBasis: "100%" },
  quickCopy: { flex: 1, minWidth: 0 },
  quickCardPressed: { opacity: 0.88 },
  quickIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm + 3,
    alignItems: "center",
    justifyContent: "center",
  },
  quickTitle: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.text },
  quickSubtitle: {
    marginTop: 2,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
  },
  quickBadge: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.md,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  quickBadgeText: { color: colors.textInverse, fontSize: 9, fontWeight: "700" },

  /* sub tabs */
  subTabs: {
    flexDirection: "row",
    marginTop: spacing.sm,
    marginHorizontal: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSoft,
  },
  subTab: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  subTabLabel: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.textTertiary },
  subTabLabelActive: { color: colors.text, fontWeight: "800" },
  subTabPriv: { fontSize: fontSize.badge, color: colors.textTertiary, marginTop: 1 },
  subTabUnderline: {
    marginTop: spacing.xxs + 1,
    width: 22,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.brand,
  },
  subTabFilter: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },

  /* wall */
  wallRow: { flexDirection: "row", marginTop: spacing.md },
  wallCol: { flex: 1 },
  wallState: { marginTop: spacing.lg },
  });
}
