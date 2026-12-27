import { AppIcon } from "@/components/AppIcon";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import type { ContentViewModel, MediaRef } from "@/api/types";
import { ActionSheet, type ActionSheetItem } from "@/components/action-sheet";
import { Avatar, type IconName } from "@/components/ui";
import { SmartImage } from "@/components/smart-image";
import { IdentityNameplate } from "@/components/identity-nameplate";
import { hapticLight, hapticSelection } from "@/lib/haptics";
import { resolveMediaUrl } from "@/lib/media";
import { formatRelativeTime } from "@/lib/format";
import { estimateCoverHeight } from "@/lib/feed-layout";
import { isLetterContent, LETTER_SURFACE } from "@/lib/content-letter";
import { contentKindLabel, useContentKindTone } from "@/theme/accent";
import { elevation, fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { FeedLayout } from "@/theme/FeedLayoutContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export type { FeedLayout };

/* ------------------------------------------------------------- Mode toggle */

/** Pill segmented control: 瀑布流 / 高密度. */
export function FeedModeToggle({
  value,
  onChange,
}: {
  value: FeedLayout;
  onChange: (next: FeedLayout) => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const options: Array<{ key: FeedLayout; label: string }> = [
    { key: "comfortable", label: "舒适" },
    { key: "waterfall", label: "瀑布流" },
    { key: "dense", label: "高密度" },
  ];
  return (
    <View style={styles.modeBar} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => {
              hapticSelection();
              onChange(o.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.modeSeg, active && styles.modeSegActive]}
          >
            <Text style={[styles.modeSegLabel, active && styles.modeSegLabelActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------------------------------------------------------- Filter chips */

export const HOME_FILTER_OPTIONS: Array<{ key: string; label: string }> = [
  { key: "all", label: "全部" },
  { key: "daily", label: "日常" },
  { key: "circle", label: "圈子" },
  { key: "buddy", label: "搭子" },
  { key: "market", label: "闲置" },
  { key: "errand", label: "互助" },
  { key: "lost", label: "失物" },
];

/** Horizontal pill chip rail that mirrors the web quick-type filters. */
export function HomeFilterChips({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRail}
    >
      {HOME_FILTER_OPTIONS.map((o) => {
        const active = (value ?? "all") === o.key;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key === "all" ? null : o.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/* --------------------------------------------------------- Media helpers */

function firstMedia(post: ContentViewModel): MediaRef | null {
  const ref = post.bodyMedia?.[0] ?? post.media?.[0] ?? null;
  return ref && ref.publicUrl ? ref : null;
}

function allMedia(post: ContentViewModel): MediaRef[] {
  const refs = [...(post.bodyMedia ?? []), ...(post.media ?? [])];
  return refs.filter((r) => r.publicUrl);
}

/* --------------------------------------------------------- Card wrappers */

/** Waterfall card that owns its long-press action sheet (hook at component root). */
export function WaterfallFeedCard(props: {
  post: ContentViewModel;
  width: number;
  onPress: (post: ContentViewModel) => void;
  onPressAuthor?: (authorId: string) => void;
  onToggleLike?: (post: ContentViewModel) => void;
  onToggleSave?: (post: ContentViewModel) => void;
  onHide?: (post: ContentViewModel) => void;
}) {
  const { open, sheet } = useFeedCardSheet({
    post: props.post,
    onToggleLike: props.onToggleLike,
    onToggleSave: props.onToggleSave,
    onHide: props.onHide,
    onOpen: props.onPress,
  });
  return (
    <>
      <WaterfallCard {...props} onLongPress={open} />
      {sheet}
    </>
  );
}

/** Dense card that owns its long-press action sheet. */
export function DenseFeedCard(props: {
  post: ContentViewModel;
  onPress: (post: ContentViewModel) => void;
  onToggleLike?: (post: ContentViewModel) => void;
  onToggleSave?: (post: ContentViewModel) => void;
  onHide?: (post: ContentViewModel) => void;
}) {
  const { open, sheet } = useFeedCardSheet({
    post: props.post,
    onToggleLike: props.onToggleLike,
    onToggleSave: props.onToggleSave,
    onHide: props.onHide,
    onOpen: props.onPress,
  });
  return (
    <>
      <DenseCard {...props} onLongPress={open} />
      {sheet}
    </>
  );
}

/* --------------------------------------------------------- Waterfall card */

export function WaterfallCard({
  post,
  width,
  onPress,
  onPressAuthor,
  onLongPress,
}: {
  post: ContentViewModel;
  width: number;
  onPress: (post: ContentViewModel) => void;
  onPressAuthor?: (authorId: string) => void;
  onLongPress: (post: ContentViewModel) => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const ref = firstMedia(post);
  const image = ref ? resolveMediaUrl(ref.publicUrl) : null;
  const mediaCount = allMedia(post).length;
  const coverH = estimateCoverHeight(post, width);
  const tone = useContentKindTone(post.kind);
  const kindLabel = contentKindLabel(post.kind);

  return (
    <Pressable
      onPress={() => onPress(post)}
      onLongPress={() => onLongPress(post)}
      delayLongPress={250}
      accessibilityRole="button"
      accessibilityLabel={post.title || "查看帖子"}
      style={({ pressed }) => [styles.wCard, pressed && styles.wCardPressed]}
    >
      {image ? <View style={[styles.wCover, { width, height: coverH }]}>
        <SmartImage
          uri={image}
          kind={post.kind}
          title={post.title || post.summary}
          contentFit="cover"
          iconSize={34}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.wKindBadge, { backgroundColor: tone.base }]}>
          <Text style={styles.wKindText} numberOfLines={1}>
            {kindLabel}
          </Text>
        </View>
        {mediaCount > 1 ? (
          <View style={styles.wMoreBadge}>
            <Text style={styles.wMoreText}>+{mediaCount - 1}</Text>
          </View>
        ) : null}
        <View style={styles.wCoverLikes}>
          <AppIcon name="heart" size={10} color={colors.textInverse} />
          <Text style={styles.wCoverLikesText} numberOfLines={1}>
            {compactCount(post.interaction.likeCount)}
          </Text>
        </View>
      </View> : null}

      <View style={styles.wBody}>
        {!image ? <Text style={[styles.wKindText, { color: tone.ink, marginBottom: spacing.xs }]}>{kindLabel}</Text> : null}
        <Text style={styles.wTitle} numberOfLines={2}>
          {post.title || post.summary}
        </Text>
        <View style={styles.wMeta}>
          <Avatar
            uri={post.author.avatarUrl}
            initials={post.author.initials}
            size={20}
            variant="solid"
          />
          <Text style={styles.wAuthor} numberOfLines={1}>
            {post.author.name}
          </Text>
          <IdentityNameplate author={post.author} compact />
          <View style={styles.wLikes}>
            <AppIcon name="heart" size={11} color={colors.textTertiary} />
            <Text style={styles.wLikesText} numberOfLines={1}>
              {compactCount(post.interaction.likeCount)}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------ Dense card */

export function DenseCard({
  post,
  onPress,
  onLongPress,
}: {
  post: ContentViewModel;
  onPress: (post: ContentViewModel) => void;
  onLongPress: (post: ContentViewModel) => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const ref = firstMedia(post);
  const image = ref ? resolveMediaUrl(ref.publicUrl) : null;
  const time = formatRelativeTime(post.createdAtIso ?? post.createdAt);

  return (
    <Pressable
      onPress={() => onPress(post)}
      onLongPress={() => onLongPress(post)}
      delayLongPress={250}
      accessibilityRole="button"
      accessibilityLabel={post.title || "查看帖子"}
      style={({ pressed }) => [styles.dCard, pressed && styles.dCardPressed]}
    >
      {image ? <View style={styles.dCover}>
        <SmartImage
          uri={image}
          kind={post.kind}
          title={post.title}
          contentFit="cover"
          iconSize={26}
          style={StyleSheet.absoluteFill}
        />
      </View> : null}

      <View style={styles.dContent}>
        <Text style={styles.dTitle} numberOfLines={2}>
          {post.title}
        </Text>
        {post.summary ? (
          <Text style={styles.dSummary} numberOfLines={2}>
            {post.summary}
          </Text>
        ) : null}
        <View style={styles.dFooter}>
          <Avatar
            uri={post.author.avatarUrl}
            initials={post.author.initials}
            size={18}
            variant="solid"
          />
          <Text style={styles.dAuthor} numberOfLines={1}>
            {post.author.name} · {time}
          </Text>
          <IdentityNameplate author={post.author} compact />
          <Text style={styles.dStats} numberOfLines={1}>
            ♡{compactCount(post.interaction.likeCount)} · 💬{compactCount(post.interaction.commentCount)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------- Comfortable card */

/** Comfortable card that owns its long-press action sheet. */
export function ComfortableFeedCard(props: {
  post: ContentViewModel;
  onPress: (post: ContentViewModel) => void;
  onToggleLike?: (post: ContentViewModel) => void;
  onToggleSave?: (post: ContentViewModel) => void;
  onHide?: (post: ContentViewModel) => void;
}) {
  const { open, sheet } = useFeedCardSheet({
    post: props.post,
    onToggleLike: props.onToggleLike,
    onToggleSave: props.onToggleSave,
    onHide: props.onHide,
    onOpen: props.onPress,
  });
  return (
    <>
      <ComfortableCard {...props} onLongPress={open} />
      {sheet}
    </>
  );
}

/**
 * Comfortable (单列大卡) layout. Full-width card with a large 16:9~4:3 cover on
 * top, generous title/summary spacing, a complete author row and a full
 * interaction row below - built on the 2.0 design language (not the 1.x card).
 */
export function ComfortableCard({
  post,
  onPress,
  onLongPress,
  onToggleLike,
  onToggleSave,
}: {
  post: ContentViewModel;
  onPress: (post: ContentViewModel) => void;
  onLongPress: (post: ContentViewModel) => void;
  onToggleLike?: (post: ContentViewModel) => void;
  onToggleSave?: (post: ContentViewModel) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { width } = useWindowDimensions();

  const refs = allMedia(post);
  const mediaCount = refs.length;
  const coverW = width - 56;
  const tone = useContentKindTone(post.kind);
  const kindLabel = contentKindLabel(post.kind);
  const time = formatRelativeTime(post.createdAtIso ?? post.createdAt);
  const gap = 2;
  const cell2 = (coverW - gap) / 2;
  const cell3 = (coverW - gap * 2) / 3;
  const shown = refs.slice(0, 6);
  const price = post.marketPricing?.sale;
  const letter = isLetterContent(post);
  const mutedTint = letter ? colors.letterMuted : colors.textSecondary;

  const mediaBlock = mediaCount === 1 ? (
    <View style={[styles.cCover, { height: Math.round(coverW * 0.75), borderRadius: 16 }]}>
      <SmartImage
        uri={resolveMediaUrl(shown[0].publicUrl)}
        kind={post.kind}
        title={post.title || post.summary}
        contentFit="cover"
        iconSize={44}
        style={StyleSheet.absoluteFill}
      />
    </View>
  ) : mediaCount > 1 ? (
    <View style={[styles.cGrid, { borderRadius: 16 }]}>
      {mediaCount === 3 ? (
        <>
          <View style={{ width: cell2, height: cell2 * 2 + gap, overflow: "hidden" }}>
            <SmartImage uri={resolveMediaUrl(shown[0].publicUrl)} kind={post.kind} title={post.title} contentFit="cover" style={StyleSheet.absoluteFill} />
          </View>
          <View style={{ gap }}>
            {shown.slice(1, 3).map((ref) => (
              <View key={ref.id} style={{ width: cell2, height: cell2, overflow: "hidden" }}>
                <SmartImage uri={resolveMediaUrl(ref.publicUrl)} kind={post.kind} title={post.title} contentFit="cover" style={StyleSheet.absoluteFill} />
              </View>
            ))}
          </View>
        </>
      ) : (
        shown.map((ref, index) => {
          const cols = mediaCount <= 4 ? 2 : 3;
          const cell = cols === 2 ? cell2 : cell3;
          const isLast = index === shown.length - 1 && mediaCount > shown.length;
          return (
            <View key={ref.id} style={{ width: cell, height: cell, overflow: "hidden" }}>
              <SmartImage uri={resolveMediaUrl(ref.publicUrl)} kind={post.kind} title={post.title} contentFit="cover" style={StyleSheet.absoluteFill} />
              {isLast ? (
                <View style={styles.cMoreOverlay}>
                  <Text style={styles.cMoreText}>+{mediaCount - shown.length}</Text>
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </View>
  ) : null;

  return (
    <Pressable
      onPress={() => onPress(post)}
      onLongPress={() => onLongPress(post)}
      delayLongPress={250}
      accessibilityRole="button"
      accessibilityLabel={post.title || "查看帖子"}
      style={({ pressed }) => [styles.cCard, letter && styles.cCardLetter, pressed && styles.cCardPressed]}
    >
      <View style={styles.cBody}>
        <View style={styles.cAuthorRow}>
          <Avatar uri={post.author.avatarUrl} initials={post.author.initials} size={38} variant="solid" />
          <View style={styles.cAuthorMeta}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={[styles.cAuthorName, letter && styles.cAuthorNameLetter]} numberOfLines={1}>
                {post.author.name}
              </Text>
              <IdentityNameplate author={post.author} />
            </View>
            <Text style={[styles.cTime, letter && styles.cTimeLetter]} numberOfLines={1}>
              {post.source.name} · {time}
            </Text>
          </View>
        </View>

        <Text style={[styles.cTitle, letter && styles.cTitleLetter]} numberOfLines={2}>
          {post.title || post.summary}
        </Text>
        {post.summary && post.title ? (
          <Text style={[styles.cSummary, letter && styles.cSummaryLetter]} numberOfLines={3}>
            {post.summary}
          </Text>
        ) : null}

        {mediaBlock}

        {price || post.tags.length ? (
          <View style={styles.cMetaRow}>
            {price ? (
              <View style={styles.cPrice}>
                <Text style={styles.cPriceText}>¥{price}</Text>
              </View>
            ) : null}
            {post.tags.slice(0, 2).map((tag) => (
              <Text key={tag} style={styles.cTag} numberOfLines={1}>
                #{tag}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={[styles.cActionRow, letter && styles.cActionRowLetter]}>
          <Text style={[styles.cKindLabel, { color: letter ? colors.letterMuted : tone.ink }]} numberOfLines={1}>
            {kindLabel}
          </Text>
          <View style={styles.cActionGroup}>
            <Pressable
              onPress={() => onPress(post)}
              hitSlop={6}
              style={styles.cActionBtn}
              accessibilityRole="button"
              accessibilityLabel={`评论 ${post.interaction.commentCount}`}
            >
              <AppIcon name="chatbubble-outline" size={19} color={mutedTint} />
              <Text style={[styles.cActionText, letter && styles.cActionTextLetter]}>{compactCount(post.interaction.commentCount)}</Text>
            </Pressable>
            <Pressable
              onPress={() => onToggleLike?.(post)}
              hitSlop={6}
              style={styles.cActionBtn}
              accessibilityRole="button"
              accessibilityLabel={post.interaction.liked ? "取消点赞" : "点赞"}
            >
              <AppIcon name={post.interaction.liked ? "heart" : "heart-outline"} size={19} color={post.interaction.liked ? colors.danger : mutedTint} />
              <Text style={[styles.cActionText, letter && styles.cActionTextLetter]}>{compactCount(post.interaction.likeCount)}</Text>
            </Pressable>
            <Pressable
              onPress={() => onToggleSave?.(post)}
              hitSlop={6}
              style={styles.cActionBtn}
              accessibilityRole="button"
              accessibilityLabel={post.interaction.saved ? "取消收藏" : "收藏"}
            >
              <AppIcon name={post.interaction.saved ? "bookmark" : "bookmark-outline"} size={19} color={post.interaction.saved ? colors.brand : mutedTint} />
              <Text style={[styles.cActionText, letter && styles.cActionTextLetter]}>{compactCount(post.interaction.saveCount)}</Text>
            </Pressable>
            <Pressable
              onPress={() => onLongPress(post)}
              hitSlop={6}
              style={styles.cActionBtn}
              accessibilityRole="button"
              accessibilityLabel="更多操作"
            >
              <AppIcon name="ellipsis-horizontal" size={19} color={mutedTint} />
            </Pressable>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------- Long-press sheet */

/**
 * Shared long-press action sheet for feed cards:
 * 赞 / 评论 / 收藏 / 分享 / 不感兴趣 / 举报.
 */
export function useFeedCardSheet({
  post,
  onToggleLike,
  onToggleSave,
  onHide,
  onOpen,
}: {
  post: ContentViewModel;
  onToggleLike?: (post: ContentViewModel) => void;
  onToggleSave?: (post: ContentViewModel) => void;
  onHide?: (post: ContentViewModel) => void;
  onOpen: (post: ContentViewModel) => void;
}) {
  const navigation = useNavigation<Nav>();
  const [visible, setVisible] = useState(false);
  const interaction = post.interaction;

  const open = useCallback(() => {
    hapticSelection();
    setVisible(true);
  }, []);

  const share = useCallback(() => {
    const url = post.detailHref;
    const title = post.hasExplicitTitle && post.title ? post.title : "校园同学圈";
    void Share.share({ message: `${title}\n${url}`, url }).catch(() => undefined);
  }, [post.detailHref, post.hasExplicitTitle, post.title]);

  const items: ActionSheetItem[] = [
    ...(onToggleLike
      ? [
          {
            key: "like",
            label: interaction.liked ? "取消点赞" : "点赞",
            icon: (interaction.liked ? "heart" : "heart-outline") as IconName,
            onSelect: () => {
              hapticLight();
              onToggleLike(post);
            },
          },
        ]
      : []),
    { key: "comment", label: "评论", icon: "chatbubble-outline" as IconName, onSelect: () => onOpen(post) },
    ...(onToggleSave
      ? [
          {
            key: "save",
            label: interaction.saved ? "取消收藏" : "收藏",
            icon: (interaction.saved ? "bookmark" : "bookmark-outline") as IconName,
            onSelect: () => {
              hapticLight();
              onToggleSave(post);
            },
          },
        ]
      : []),
    { key: "share", label: "分享", icon: "share-social-outline" as IconName, onSelect: share },
    ...(onHide
      ? [
          {
            key: "hide",
            label: "不感兴趣",
            description: "减少同类内容展示",
            icon: "eye-off-outline" as IconName,
            onSelect: () => onHide(post),
          },
        ]
      : []),
    {
      key: "report",
      label: "举报",
      description: "选择原因并提交审核",
      icon: "flag-outline" as IconName,
      danger: true,
      onSelect: () =>
        navigation.navigate("Report", {
          targetType: "post",
          targetId: post.contentId,
          title: post.title,
        }),
    },
  ];

  const sheet = (
    <ActionSheet
      visible={visible}
      onClose={() => setVisible(false)}
      title={post.hasExplicitTitle && post.title ? post.title : "更多操作"}
      items={items}
    />
  );

  return { open, sheet };
}

/* --------------------------------------------------------------- internals */

function compactCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  /* mode toggle */
  modeBar: {
    flexDirection: "row",
    alignSelf: "flex-start",
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    padding: 3,
    gap: 2,
  },
  modeSeg: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  modeSegActive: { backgroundColor: colors.surface, ...elevation.cardSm },
  modeSegLabel: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
  modeSegLabelActive: { color: colors.brand },

  /* filter chips */
  chipRail: { flexDirection: "row", gap: 8, paddingVertical: 2, alignItems: "center", paddingRight: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipLabel: { fontSize: 12, fontWeight: "500", color: colors.textSecondary },
  chipLabelActive: { color: colors.textInverse, fontWeight: "700" },

  /* waterfall card */
  wCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
    marginBottom: 10,
    ...elevation.cardSm,
  },
  wCardPressed: { opacity: 0.9 },
  wCover: { overflow: "hidden", backgroundColor: colors.skeleton },
  wPlaceholder: { alignItems: "center", justifyContent: "center" },
  wKindBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  wKindText: { color: colors.textInverse, fontSize: 10, fontWeight: "700" },
  wMoreBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: "rgba(10,14,16,0.55)",
  },
  wMoreText: { color: colors.textInverse, fontSize: 10, fontWeight: "700" },
  wCoverLikes: {
    position: "absolute",
    right: 8,
    bottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: "rgba(10,14,16,0.45)",
  },
  wCoverLikesText: { color: colors.textInverse, fontSize: 10, fontWeight: "700" },
  wBody: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 9 },
  wTitle: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: colors.text },
  wMeta: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 7 },
  wAuthor: { flex: 1, fontSize: 11, color: colors.textSecondary },
  wLikes: { flexDirection: "row", alignItems: "center", gap: 2 },
  wLikesText: { fontSize: 11, color: colors.textTertiary, fontVariant: ["tabular-nums"] },

  /* dense card */
  dCard: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 12,
    marginBottom: 10,
    ...elevation.cardSm,
  },
  dCardPressed: { opacity: 0.9 },
  dCover: { width: 96, height: 96, borderRadius: 10, overflow: "hidden" },
  dContent: { flex: 1, minWidth: 0 },
  dTitle: { fontSize: 14, lineHeight: 19, fontWeight: "600", color: colors.text },
  dSummary: { marginTop: 3, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  dFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: "auto",
    paddingTop: 6,
  },
  dAuthor: { flex: 1, fontSize: 11, color: colors.textSecondary },
  /* comfortable card — mirrors Web community-content-card comfortable flow */
  cCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    overflow: "hidden",
    marginBottom: 14,
  },
  cCardPressed: { opacity: 0.92 },
  cCardLetter: {
    backgroundColor: colors.letter,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LETTER_SURFACE.border,
  },
  cTitleLetter: { color: colors.letterForeground },
  cSummaryLetter: { color: colors.letterMuted },
  cAuthorNameLetter: { color: colors.letterForeground },
  cTimeLetter: { color: colors.letterMuted },
  cActionRowLetter: { borderTopColor: LETTER_SURFACE.border },
  cActionTextLetter: { color: colors.letterMuted },
  cCover: { width: "100%", overflow: "hidden", marginTop: spacing.sm },
  cGrid: { flexDirection: "row", gap: 2, overflow: "hidden", marginTop: spacing.sm },
  cMoreOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(15,23,42,0.45)", alignItems: "center", justifyContent: "center" },
  cMoreText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  cBody: { padding: 14 },
  cTitle: { fontSize: 17, lineHeight: 25, fontWeight: "700", color: colors.text },
  cSummary: { marginTop: 4, fontSize: 15, lineHeight: 24, color: colors.textSecondary },
  cAuthorRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  cAuthorMeta: { flex: 1, minWidth: 0 },
  cAuthorName: { fontSize: 15, fontWeight: "600", color: colors.text },
  cTime: { fontSize: 13, color: colors.textTertiary, marginTop: 1 },
  cMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: spacing.sm, flexWrap: "wrap" },
  cTag: { fontSize: 13, color: colors.textTertiary },
  cPrice: { backgroundColor: colors.brandSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  cPriceText: { fontSize: 15, fontWeight: "700", color: colors.brand },
  cActionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSoft,
  },
  cKindLabel: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
  cActionGroup: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  cActionBtn: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 44, minWidth: 44, justifyContent: "center" },
  cActionItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  cActionText: { fontSize: 15, color: colors.textSecondary, fontVariant: ["tabular-nums"] },
  dStats: { fontSize: 11, color: colors.textTertiary, fontVariant: ["tabular-nums"] },
  });
}
