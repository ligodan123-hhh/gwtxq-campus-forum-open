import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { Avatar, Tag, type IconName } from "@/components/ui";
import { accents, elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";
import type { Accent } from "@/theme/tokens";

/* ------------------------------------------------------------------ BrandHeader */

export function BrandHeader({
  onSearch,
  onMenu,
  avatarUri,
  avatarInitials,
  rightSlot,
  subtitle,
}: {
  onSearch?: () => void;
  onMenu?: () => void;
  avatarUri?: string | null;
  avatarInitials?: string;
  rightSlot?: React.ReactNode;
  /** 2.0: tagline under the app name (e.g. 发现校园里的新鲜事). */
  subtitle?: string;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.header}>
      <Image
        source={require("../../assets/brand-icon.png")}
        style={styles.brandIcon}
        resizeMode="contain"
      />
      <View style={styles.headerTextCol}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          校园同学圈
        </Text>
        {subtitle ? (
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {rightSlot ? (
        <View style={styles.headerActions}>{rightSlot}</View>
      ) : (
        <View style={styles.headerActions}>
          {onSearch ? (
            <Pressable
              onPress={onSearch}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="搜索"
              style={({ pressed }) => [styles.iconCircle, pressed && styles.iconCirclePressed]}
            >
              <AppIcon name="search-outline" size={20} color={colors.text} />
            </Pressable>
          ) : null}
          {onMenu ? (
            <Pressable
              onPress={onMenu}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="用户菜单"
              style={({ pressed }) => [pressed && styles.avatarPressed]}
            >
              {avatarInitials ? (
                <Avatar uri={avatarUri} initials={avatarInitials} size={38} variant="solid" />
              ) : (
                <View style={[styles.iconCircle, styles.headerAvatarFallback]}>
                  <AppIcon name="person-outline" size={20} color={colors.textSecondary} />
                </View>
              )}
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

/* ------------------------------------------------------------- SegmentedControl */

export function SegmentedControl<T extends string>({
  value,
  onChange,
  segments,
}: {
  value: T;
  onChange: (next: T) => void;
  segments: Array<{ key: T; label: string; badge?: number }>;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.chipBar} accessibilityRole="tablist">
      {segments.map((s) => {
        const active = s.key === value;
        return (
          <Pressable
            key={s.key}
            onPress={() => onChange(s.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [
              styles.chipBarSegment,
              active && styles.chipBarSegmentActive,
              pressed && !active && styles.chipBarSegmentPressed,
            ]}
          >
            <Text style={[styles.chipBarLabel, active && styles.chipBarLabelActive]}>{s.label}</Text>
            {typeof s.badge === "number" && s.badge > 0 ? (
              <View style={[styles.chipBarBadge, active && styles.chipBarBadgeActive]}>
                <Text style={[styles.chipBarBadgeText, active && styles.chipBarBadgeTextActive]}>
                  {s.badge > 99 ? "99+" : String(s.badge)}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------------------------------------------------- Underline Tabs (Page) */

export function UnderlineTabs<T extends string>({
  value,
  onChange,
  segments,
}: {
  value: T;
  onChange: (next: T) => void;
  segments: Array<{ key: T; label: string }>;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {segments.map((s) => {
        const active = s.key === value;
        return (
          <Pressable
            key={s.key}
            onPress={() => onChange(s.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={styles.tabButton}
            hitSlop={6}
          >
            <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{s.label}</Text>
            <View
              style={[
                styles.tabIndicator,
                active ? styles.tabIndicatorActive : styles.tabIndicatorInactive,
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

/* ----------------------------------------------------- Compose Entry (Pill) */

export function ComposeEntry({
  onPress,
  onFilter,
  filterActive = false,
}: {
  onPress: () => void;
  onFilter?: () => void;
  filterActive?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.composeRow}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.compose, pressed && styles.composePressed]}
        accessibilityRole="button"
        accessibilityLabel="分享一件校园新鲜事"
      >
        <AppIcon name="create-outline" size={19} color={colors.brand} />
        <Text style={styles.composeText} numberOfLines={1}>
          分享一件校园新鲜事……
        </Text>
      </Pressable>
      {onFilter ? (
        <Pressable
          onPress={onFilter}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="筛选内容"
          style={({ pressed }) => [
            styles.filterBtn,
            filterActive && styles.filterBtnActive,
            pressed && styles.composePressed,
          ]}
        >
          <AppIcon
            name="options-outline"
            size={21}
            color={filterActive ? colors.textInverse : colors.brandInk}
          />
          {filterActive ? <View style={styles.filterBtnDot} /> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

/* --------------------------------------------------------- Announcement banner */

export function AnnouncementBanner({
  title,
  body,
  actionLabel,
  onAction,
  onDismiss,
}: {
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.announce}>
      <View style={styles.announceLeftBar} />
      <AppIcon name="megaphone-outline" size={17} color={colors.brandInk} style={styles.announceIconGlyph} />
      <View style={styles.announceBody}>
        <Text style={styles.announceTitle} numberOfLines={1}>
          {title}
        </Text>
        {body ? (
          <Text style={styles.announceText} numberOfLines={1}>
            {body}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={6} accessibilityRole="button" style={styles.announceAction}>
          <Text style={styles.announceActionText}>{actionLabel}</Text>
          <AppIcon name="chevron-forward" size={13} color={colors.brandInk} />
        </Pressable>
      ) : null}
      {onDismiss ? (
        <Pressable
          onPress={onDismiss}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="关闭公告"
          style={styles.announceClose}
        >
          <AppIcon name="close" size={15} color={colors.textTertiary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/* ----------------------------------------------------- First-time onboarding */

export type OnboardingShortcutKey =
  | "feed"
  | "circles"
  | "search"
  | "profile"
  | "verification"
  | "buddy";

export function FirstTimeOnboardingCard({
  onDismiss,
  onShortcut,
}: {
  onDismiss: () => void;
  onShortcut: (key: OnboardingShortcutKey) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);

  const shortcuts: Array<{ key: OnboardingShortcutKey; icon: IconName; title: string; subtitle: string }> = [
    { key: "feed", icon: "sparkles-outline", title: "校园动态", subtitle: "同学正在聊什么" },
    { key: "circles", icon: "people-circle-outline", title: "兴趣圈子", subtitle: "加入兴趣小社区" },
    { key: "search", icon: "search-outline", title: "搜索", subtitle: "找内容、同学圈子" },
    { key: "profile", icon: "person-outline", title: "完善主页", subtitle: "让同学认识你" },
    { key: "verification", icon: "shield-checkmark-outline", title: "校园认证", subtitle: "增强身份可信度" },
    { key: "buddy", icon: "hand-left-outline", title: "搭子与互助", subtitle: "发起校园协作" },
  ];
  return (
    <View style={styles.firstTimeCard}>
      <View style={styles.firstTimeHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "收起新手指南" : "展开新手指南"} accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AppIcon name="sparkles-outline" size={18} color={colors.brand} />
          <Text style={{ flex: 1, color: colors.text, fontWeight: "700", fontSize: 13 }}>第一次来？认识同学圈</Text>
          <AppIcon name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.textSecondary} />
        </Pressable>
        <Pressable
          onPress={onDismiss}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="关闭新手指南"
          style={({ pressed }) => [styles.firstTimeClose, pressed && styles.iconCirclePressed]}
        >
          <AppIcon name="close" size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
      {expanded ? <>
      <Text style={styles.firstTimeLead}>
        普通账号即可浏览、发布、互动和私信；校园认证是可选的可信身份。
      </Text>
      <View style={styles.firstTimeGrid}>
        {shortcuts.map((s) => (
          <Pressable
            key={s.title}
            onPress={() => onShortcut(s.key)}
            style={({ pressed }) => [styles.firstTimeCell, pressed && styles.firstTimeCellPressed]}
            accessibilityRole="button"
            accessibilityLabel={s.title}
          >
            <AppIcon name={s.icon} size={18} color={colors.brand} />
            <View style={styles.firstTimeCellText}>
              <Text style={styles.firstTimeCellTitle} numberOfLines={1}>
                {s.title}
              </Text>
              <Text style={styles.firstTimeCellSubtitle} numberOfLines={1}>
                {s.subtitle}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
      </> : null}
    </View>
  );
}

/* -------------------------------------------------------------- Campus Live */

export function CampusLiveCard({
  title = "校园即时",
  subtitle = "互助、搭子与失物的新鲜动态",
  onSeeAll,
  onOpenItem,
  items,
}: {
  title?: string;
  subtitle?: string;
  onSeeAll?: () => void;
  onOpenItem?: () => void;
  items: Array<{
    badge: string;
    badgeTone: "mint" | "amber" | "coral" | "teal" | "blue";
    title: string;
    statusLabel: string;
    meta: Array<string>;
  }>;
}) {
  const colors = useColors();
  const styles = useStyles();

  const item = items[0];
  return (
    <View style={styles.liveCard}>
      <View style={styles.liveHeader}>
        <View style={styles.liveIconTile}>
          <AppIcon name="sparkles-outline" size={19} color={colors.brandInk} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.liveTitle}>{title}</Text>
          <Text style={styles.liveSubtitle}>
            {subtitle}
          </Text>
        </View>
        {onSeeAll ? (
          <Pressable
            onPress={onSeeAll}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`查看全部${title}`}
            style={styles.liveSeeAll}
          >
            <Text style={styles.liveSeeAllText}>查看全部</Text>
            <AppIcon name="chevron-forward" size={14} color={colors.brandInk} />
          </Pressable>
        ) : null}
      </View>
      {item ? (
        <Pressable
          style={({ pressed }) => [styles.liveInner, pressed && { opacity: 0.88 }]}
          onPress={onOpenItem}
          disabled={!onOpenItem}
          accessibilityRole="button"
          accessibilityLabel={`查看${item.badge}：${item.title}`}
        >
          <View style={styles.liveInnerTop}>
            <View style={[styles.livePill, { backgroundColor: liveTone(item.badgeTone).soft }]}>
              <AppIcon name={livePillIcon(item.badge)} size={14} color={liveTone(item.badgeTone).ink} />
              <Text style={[styles.livePillText, { color: liveTone(item.badgeTone).ink }]}>
                {item.badge}
              </Text>
            </View>
            <Text style={styles.liveStatus}>{item.statusLabel}</Text>
          </View>
          <Text style={styles.liveItemTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <View style={styles.liveMeta}>
            {item.meta
              .filter((m) => m && !/(待确认|待定|待补充|未知)$/.test(m) && m.trim().length > 0)
              .slice(0, 2)
              .map((m) => (
              <View key={m} style={styles.liveMetaRow}>
                <AppIcon
                  name={m.includes("时间") || m.includes("日期") ? "time-outline" : "location-outline"}
                  size={13}
                  color={colors.textTertiary}
                />
                <Text style={styles.liveMetaText} numberOfLines={1}>
                  {m}
                </Text>
              </View>
            ))}
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

function livePillIcon(badge: string): IconName {
  if (badge.includes("搭子")) return "people-outline";
  if (badge.includes("失物")) return "gift-outline";
  if (badge.includes("互助")) return "construct-outline";
  return "sparkles-outline";
}

function liveTone(tone: "mint" | "amber" | "coral" | "teal" | "blue"): Accent {
  return accents[tone === "teal" ? "teal" : tone === "blue" ? "blue" : tone === "amber" ? "gold" : tone === "coral" ? "coral" : "mint"];
}

/* --------------------------------------------------------- Profile Header */

export function ProfileHeaderCard({
  nickname,
  verified,
  handle,
  role,
  campus,
  badgeLabel,
  badges,
  metaLine,
  onEdit,
  avatarUrl,
  initials,
}: {
  nickname: string;
  verified?: boolean;
  handle: string;
  role?: string;
  campus?: string;
  badgeLabel?: string;
  badges?: Array<{ label: string; icon?: string }>;
  metaLine?: string;
  onEdit?: () => void;
  avatarUrl?: string | null;
  initials: string;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.profileCard}>
      <View style={styles.profileCardTopRow}>
        <Avatar uri={avatarUrl} initials={initials} size={88} accentColor={colors.brandInk} />
        {onEdit ? (
          <Pressable
            onPress={onEdit}
            style={({ pressed }) => [styles.editBtn, pressed && styles.editBtnPressed]}
            accessibilityRole="button"
            accessibilityLabel="编辑资料"
          >
            <Text style={styles.editBtnText}>编辑资料</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.profileNameRow}>
        <Text style={styles.profileName} numberOfLines={1}>
          {nickname}
        </Text>
        {verified ? (
          <AppIcon name="checkmark-circle" size={16} color={colors.accentBlueFg} />
        ) : null}
      </View>
      <Text style={styles.profileHandle} numberOfLines={1}>
        @{handle}
      </Text>
      {role ? <Text style={styles.profileRole}>{role}</Text> : null}
      {campus ? (
        <View style={styles.profileCampus}>
          <AppIcon name="school-outline" size={13} color={colors.textTertiary} />
          <Text style={styles.profileCampusText} numberOfLines={1}>
            {campus}
          </Text>
        </View>
      ) : null}
      {metaLine ? (
        <Pressable hitSlop={6} accessibilityRole="button">
          <Text style={styles.profileMetaLink}>
            <Text style={styles.profileMetaLinkCaret}>▾ </Text>
            {metaLine}
          </Text>
        </Pressable>
      ) : null}
      {badges && badges.length > 0 ? (
        <View style={styles.profileBadgeRow}>
          {badges.map((b, i) => (
            <Tag
              key={`${b.label}-${i}`}
              label={b.icon ? `${b.icon} ${b.label}` : b.label}
              accent={i === 0 ? accents.teal : accents.gold}
              emphasised={i === 0}
            />
          ))}
        </View>
      ) : badgeLabel ? (
        <View style={styles.profileBadgeRow}>
          <Tag label={badgeLabel} accent={accents.teal} emphasised />
        </View>
      ) : null}
    </View>
  );
}

/* --------------------------------------------------------- Quick Actions Grid */

export function QuickActionRow({
  items,
}: {
  items: Array<{ icon: IconName; title: string; subtitle?: string; onPress?: () => void }>;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.quickGrid}>
      {items.map((it) => (
        <Pressable
          key={it.title}
          onPress={it.onPress}
          disabled={!it.onPress}
          style={({ pressed }) => [styles.quickCell, pressed && styles.quickCellPressed]}
          accessibilityRole="button"
        >
              <View style={styles.quickIconTile}>
            <AppIcon name={it.icon} size={20} color={colors.brandInk} />
          </View>
          <Text style={styles.quickTitle} numberOfLines={1}>
            {it.title}
          </Text>
          {it.subtitle ? (
            <Text style={styles.quickSubtitle} numberOfLines={1}>
              {it.subtitle}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

/* ----------------------------------------------------- Section Card wrapper */

export function SectionCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const styles = useStyles();

  return <View style={[styles.sectionCard, style]}>{children}</View>;
}

/* ----------------------------------------------------- Page Title (H1) */

export function PageTitle({
  title,
  subtitle,
  rightSlot,
}: {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.pageTitle}>
      <View style={{ flex: 1 }}>
        <Text style={styles.pageTitleText} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.pageSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {rightSlot}
    </View>
  );
}

/* ----------------------------------------------------- HorizFilterBar (legacy) */

export function HorizFilterBar<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (next: T) => void;
  options: Array<{ key: T; label: string }>;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filterBar}
    >
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            style={({ pressed }) => [
              styles.filterChip,
              active && styles.filterChipActive,
              pressed && !active && styles.filterChipPressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.filterChipLabel, active && styles.filterChipLabelActive]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export const __useFn = useCallback; // satisfy unused-export check

function useStyles() {
  const { colors, isDark } = useTheme();
  return StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 2,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    minHeight: 46,
    paddingVertical: spacing.xs + 2,
  },
  brandIcon: { width: 28, height: 28, borderRadius: 8 },
  headerTextCol: { flex: 1 },
  headerTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    marginTop: 1,
    fontSize: 10,
    lineHeight: 13,
    color: colors.textTertiary,
  },
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  iconCirclePressed: { backgroundColor: colors.surfaceSunken },
  avatarPressed: { opacity: 0.8 },
  headerAvatarFallback: { borderWidth: 0 },

  chipBar: {
    flexDirection: "row",
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.chipBarOuter,
    padding: 6,
    gap: 4,
    ...elevation.chipBar,
  },
  chipBarSegment: {
    flex: 1,
    minHeight: 36,
    borderRadius: radius.chipBarInner,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 4,
  },
  chipBarSegmentActive: {
    backgroundColor: colors.brandSoft,
  },
  chipBarSegmentPressed: { backgroundColor: colors.surfaceSunken },
  chipBarLabel: {
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  chipBarLabelActive: { color: colors.brandInk },
  chipBarBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  chipBarBadgeActive: { backgroundColor: colors.danger },
  chipBarBadgeText: {
    color: colors.textInverse,
    fontSize: fontSize.badge,
    lineHeight: lineHeight.badge,
    fontWeight: "700",
  },
  chipBarBadgeTextActive: { color: colors.textInverse },

  tabs: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tabButton: {
    flex: 1,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  tabLabel: {
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  tabLabelActive: { color: colors.text, fontWeight: "800" },
  tabIndicator: {
    height: 3,
    borderRadius: 2,
  },
  tabIndicatorActive: { backgroundColor: colors.brand, width: 22 },
  tabIndicatorInactive: { backgroundColor: "transparent", width: 22 },

  composeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  compose: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 2,
    paddingHorizontal: spacing.lg,
    height: 44,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.lg + 2,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  composePressed: { opacity: 0.8 },
  composeText: {
    flex: 1,
    color: colors.textTertiary,
    fontSize: 14,
  },
  filterBtn: {
    width: 46,
    height: 46,
    borderRadius: radius.lg + 2,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBtnActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  filterBtnDot: {
    position: "absolute",
    top: 9,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.textInverse,
  },

  announce: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.brandSoft,
    borderRadius: 12,
    paddingVertical: spacing.sm + 2,
    paddingLeft: spacing.md - 2,
    paddingRight: spacing.sm,
  },
  announceLeftBar: {
    width: 3,
    alignSelf: "stretch",
    backgroundColor: colors.brand,
    borderRadius: 2,
    marginRight: spacing.xs,
  },
  announceIconGlyph: { flexShrink: 0 },
  announceBody: { flex: 1, minWidth: 0 },
  announceTitle: { fontSize: 12, fontWeight: "800", color: colors.brandInk },
  announceText: {
    marginTop: 1,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
  },
  announceAction: { flexDirection: "row", alignItems: "center", gap: 1, flexShrink: 0 },
  announceActionText: {
    fontSize: fontSize.footnote,
    fontWeight: "800",
    color: colors.brandInk,
  },
  announceClose: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },

  firstTimeCard: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: isDark ? colors.surfaceElevated : "#F1FAF8",
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: isDark ? colors.border : "#DDEFEA",
  },
  firstTimeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  firstTimeClose: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  firstTimeEyebrow: {
    fontSize: fontSize.footnote,
    lineHeight: lineHeight.footnote,
    color: colors.brandInk,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  firstTimeTitle: {
    marginTop: spacing.sm + 2,
    fontSize: fontSize.h2,
    lineHeight: 30,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.3,
  },
  firstTimeLead: {
    marginTop: spacing.sm,
    fontSize: fontSize.body,
    lineHeight: lineHeight.body + 2,
    color: colors.textSecondary,
  },
  firstTimeGrid: {
    marginTop: spacing.md + 2,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  firstTimeCell: {
    width: "47.4%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.lg + 2,
    paddingHorizontal: 8,
    paddingVertical: spacing.md + 1,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  firstTimeCellPressed: { opacity: 0.85 },
  firstTimeCellText: { flex: 1 },
  firstTimeCellTitle: {
    fontSize: fontSize.body,
    fontWeight: "800",
    color: colors.text,
  },
  firstTimeCellSubtitle: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
  },

  liveCard: {
    padding: spacing.md + 2,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    ...elevation.sm,
  },
  liveHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 2,
    marginBottom: spacing.sm + 2,
  },
  liveIconTile: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  liveTitle: { fontSize: 16, lineHeight: 21, fontWeight: "800", color: colors.text },
  liveSubtitle: {
    marginTop: 2,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.textTertiary,
  },
  liveSeeAll: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  liveSeeAllText: {
    fontSize: fontSize.footnote,
    fontWeight: "800",
    color: colors.brandInk,
  },
  liveInner: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.lg,
    padding: spacing.sm + 2,
    paddingVertical: spacing.sm,
  },
  liveInnerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  livePillText: { fontSize: fontSize.footnote, fontWeight: "800" },
  liveStatus: {
    fontSize: fontSize.footnote,
    fontWeight: "800",
    color: colors.brand,
  },
  liveItemTitle: {
    marginTop: spacing.xs + 2,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "800",
    color: colors.text,
  },
  liveMeta: { marginTop: spacing.xs, gap: spacing.xs },
  liveMetaRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  liveMetaText: {
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.textSecondary,
    flex: 1,
  },

  profileCard: {
    paddingHorizontal: spacing.lg,
    paddingTop: 0,
    paddingBottom: spacing.md,
    backgroundColor: colors.surface,
    marginTop: -44, // overlap avatar onto hero band
  },
  profileCardTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  editBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  editBtnPressed: { backgroundColor: colors.surfaceSunken },
  editBtnText: {
    fontSize: fontSize.footnote,
    fontWeight: "600",
    color: colors.text,
  },
  profileNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  profileName: {
    fontSize: fontSize.titleLg,
    lineHeight: lineHeight.titleLg,
    fontWeight: "800",
    color: colors.text,
  },
  profileHandle: {
    marginTop: 2,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
  },
  profileRole: {
    marginTop: spacing.sm,
    fontSize: fontSize.body,
    color: colors.textSecondary,
  },
  profileCampus: {
    marginTop: spacing.xs + 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  profileCampusText: {
    fontSize: fontSize.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  profileMetaLink: {
    marginTop: spacing.sm,
    fontSize: fontSize.caption,
    color: colors.textSecondary,
  },
  profileMetaLinkCaret: { color: colors.textSecondary },
  profileBadgeRow: {
    marginTop: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },

  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm + 2,
  },
  quickCell: {
    flexBasis: "48%",
    flexGrow: 1,
    alignItems: "center",
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md + 2,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickCellPressed: { backgroundColor: colors.surfaceMuted, opacity: 0.9 },
  quickIconTile: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  quickTitle: {
    fontSize: fontSize.body,
    fontWeight: "700",
    color: colors.text,
  },
  quickSubtitle: {
    fontSize: fontSize.caption,
    color: colors.textTertiary,
  },

  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },

  pageTitle: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
  },
  pageTitleText: {
    fontSize: fontSize.h1,
    lineHeight: lineHeight.h1,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.5,
  },
  pageSubtitle: {
    marginTop: 4,
    fontSize: fontSize.body,
    color: colors.textSecondary,
  },

  filterBar: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  filterChipActive: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  filterChipPressed: { opacity: 0.85 },
  filterChipLabel: {
    fontSize: fontSize.footnote,
    color: colors.textSecondary,
    fontWeight: "500",
  },
  filterChipLabelActive: { color: colors.textInverse, fontWeight: "700" },
  });
}
