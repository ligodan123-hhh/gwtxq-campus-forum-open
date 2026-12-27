import { AppIcon } from "@/components/AppIcon";
import { useNavigation } from "@react-navigation/native";
import { Image } from "expo-image";
import { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { ContentViewModel } from "@/api/types";
import { Avatar } from "@/components/ui";
import { hapticLight, hapticSelection } from "@/lib/haptics";
import { formatRelativeTime } from "@/lib/format";
import { formatCampusDateTime } from "../../../lib/campus-time";
import { pickMediaUrl } from "@/lib/media";
import { BUDDY_CATEGORIES } from "../../../lib/campus-real-life";
import { filterNativeFeaturePosts, nativeLostSide } from "@/lib/feature-filters";
import { describeFeaturePost } from "../../../lib/feature-circle-presentation";
import { ErrorState, LoadingState } from "@/components/states";
import { useFeed } from "@/hooks/queries";
import { contentKindsDark, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * W3 功能圈门面（闲置集市 / 搭子招募 / 互助任务 / 技能服务 / 失物招领 / 树洞）。
 *
 * 由 circles-screen 六类情绪色大入口卡导航进来：按 featureType 渲染专属主题色头部、
 * 筛选条与过滤后的帖子瀑布流。闲置用商品卡（琥珀大价格 + 成色 + 校区），搭子用招募卡
 * （类别 pill + 时间地点 + 参与入口）。
 *
 * 协作参与进入详情，通过服务端 workflows API 提交。
 */

type FeatureKey = "market" | "buddy" | "errand" | "skills" | "lost" | "treehole";

type FeatureTheme = {
  accent: string;
  title: string;
  subtitle: string;
  countSuffix: string;
  icon: string;
  filters: string[];
};

const FEATURE_THEMES: Record<FeatureKey, FeatureTheme> = {
  market: {
    accent: "#E8913A",
    title: "闲置集市",
    subtitle: "二手好物，校内当面交易",
    countSuffix: "件在售",
    icon: "pricetag-outline",
    filters: ["全部", "最新", "价格优先", "九成新+"],
  },
  buddy: {
    accent: "#14B8A6",
    title: "搭子招募",
    subtitle: "找个同伴，一起把事做了",
    countSuffix: "个进行中",
    icon: "people-outline",
    filters: ["全部", ...BUDDY_CATEGORIES],
  },
  errand: {
    accent: "#E5585F",
    title: "互助任务",
    subtitle: "举手之劳，帮同学一把",
    countSuffix: "个待帮",
    icon: "bicycle-outline",
    filters: ["全部", "待接单", "进行中", "已完成"],
  },
  skills: {
    accent: "#3B82F6",
    title: "技能服务",
    subtitle: "同校达人，一技之长",
    countSuffix: "位达人",
    icon: "bulb-outline",
    filters: ["全部", "学习", "设计", "编程", "音乐", "运动", "其他"],
  },
  lost: {
    accent: "#22C55E",
    title: "失物招领",
    subtitle: "丢了别慌，捡到归还",
    countSuffix: "条信息",
    icon: "search-outline",
    filters: ["我丢了", "我捡到"],
  },
  treehole: {
    accent: "#6366F1",
    title: "树洞",
    subtitle: "匿名倾诉，温暖回应",
    countSuffix: "条树洞",
    icon: "moon-outline",
    filters: ["最新", "最热"],
  },
};

/* ----------------------------------------------------- featureData helpers (W3-B) */

type Dict = Record<string, unknown>;
function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
function fd(post: ContentViewModel): Dict {
  return (post.featureData ?? {}) as Dict;
}

function errandDerived(post: ContentViewModel) {
  const d = fd(post);
  const urgency = str(d.urgency);
  return {
    category: str(d.category) ?? str(d.helpType),
    location: str(d.location),
    deadline: str(d.deadline) || str(d.expectedTime)
      ? formatCampusDateTime(str(d.deadline) ?? str(d.expectedTime))
      : undefined,
    reward: str(d.reward) ?? str(d.rewardDescription),
    urgent: Boolean(urgency?.includes("急")),
  };
}

function lostDerived(post: ContentViewModel) {
  const d = fd(post);
  return {
    side: nativeLostSide(post),
    location: str(d.location),
    time: str(d.time) || str(d.lostTime)
      ? formatCampusDateTime(str(d.time) ?? str(d.lostTime))
      : undefined,
    pickup: str(d.pickupSpot),
  };
}

/* ------------------------------------------------------------------ screen --- */

export function FeatureCircleScreen({ route }: { route: { params: { featureType: string } } }) {
  return <FeatureCircleContent key={route.params.featureType} featureType={route.params.featureType} />;
}

function FeatureCircleContent({ featureType }: { featureType: string }) {
  const colors = useColors();
  const styles = useStyles();

  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const raw = featureType as FeatureKey;
  const theme = FEATURE_THEMES[raw] ?? FEATURE_THEMES.market;
  const isMine = raw === "errand" || raw === "skills" || raw === "lost" || raw === "treehole";

  const [filter, setFilter] = useState(0);
  const feed = useFeed("latest", raw);
  const items = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);

  const visible = useMemo(() => filterNativeFeaturePosts(items, raw, theme.filters[filter] ?? "全部"), [raw, filter, items, theme.filters]);

  const openPost = (post: ContentViewModel) => {
    hapticSelection();
    if (isMine) {
      nav.navigate("FeatureCircleDetail", { postId: post.contentId, featureType: raw, preview: post });
    } else {
      nav.navigate("PostDetail", { postId: post.contentId, preview: post });
    }
  };

  const openComposer = () => {
    hapticSelection();
    nav.navigate("Compose", { initialKind: raw });
  };

  const renderCard = (post: ContentViewModel) => {
    if (raw === "market") {
      return <MarketProductCard post={post} onPress={() => openPost(post)} />;
    }
    if (raw === "buddy") {
      return (
        <BuddyCard
          post={post}
          onPress={() => openPost(post)}
          onJoin={() => openPost(post)}
        />
      );
    }
    if (raw === "errand") {
      return (
        <ErrandCard post={post} tone={theme.accent} status={post.status} onPress={() => openPost(post)} />
      );
    }
    if (raw === "skills") {
      return <SkillCard post={post} tone={theme.accent} onPress={() => openPost(post)} />;
    }
    if (raw === "lost") {
      return (
        <LostCard post={post} tone={theme.accent} resolved={post.status === "resolved" ? "found" : null} onPress={() => openPost(post)} />
      );
    }
    if (raw === "treehole") {
      return <TreeholeCard post={post} onPress={() => openPost(post)} />;
    }
    return <GenericFeatureCard post={post} accent={theme.accent} onPress={() => openPost(post)} />;
  };

  return (
    <View style={styles.root}>
      {/* themed header band */}
      <View style={[styles.headerBand, { paddingTop: insets.top + spacing.sm, backgroundColor: theme.accent }]}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => nav.goBack()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="返回"
          >
            <AppIcon name="chevron-back" size={22} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text style={styles.headerTitle}>{theme.title}</Text>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>
                  {items.length} 条已加载
                </Text>
              </View>
            </View>
            <Text style={styles.headerSub} numberOfLines={1}>{theme.subtitle}</Text>
          </View>
        </View>
        {/* filter chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {theme.filters.map((label, i) => {
            const active = i === filter;
            return (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  hapticSelection();
                  setFilter(i);
                }}
                style={[
                  styles.filterChip,
                  active ? styles.filterChipActive : styles.filterChipIdle,
                ]}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Text style={styles.headerSub}>筛选与排序针对已加载的 {items.length} 条内容</Text>
      </View>

      {/* feed */}
      <FlatList
        style={styles.feed}
        key={`${raw}-${isMine ? 1 : 2}`}
        data={visible}
        keyExtractor={(item) => item.feedId}
        numColumns={isMine ? 1 : 2}
        columnWrapperStyle={isMine ? undefined : styles.columnWrap}
        contentContainerStyle={{ padding: spacing.md }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={feed.isRefetching} onRefresh={() => void feed.refetch()} />
        }
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        onEndReachedThreshold={0.6}
        ListFooterComponent={feed.isFetchingNextPage ? <LoadingState /> : feed.isFetchNextPageError ? <ErrorState message="后续内容加载失败" onRetry={() => void feed.fetchNextPage()} /> : feed.isError && visible.length > 0 ? <ErrorState message="刷新失败" onRetry={() => void feed.refetch()} /> : null}
        ListEmptyComponent={
          feed.isLoading ? <LoadingState /> : feed.isError ? <ErrorState message="内容加载失败" onRetry={() => void feed.refetch()} /> : (
            <View style={styles.emptyBox}>
              <AppIcon name={theme.icon} size={40} color={colors.textTertiary} />
              <Text style={styles.emptyTitle}>{items.length ? "已加载内容暂无符合筛选的结果" : "这里还空空如也"}</Text>
              <Text style={styles.emptySub}>{items.length ? "切换筛选或继续加载后续内容" : "成为第一个发布的人吧"}</Text>
              <Pressable onPress={openComposer} style={[styles.emptyCta, { backgroundColor: theme.accent }]}>
                <Text style={styles.emptyCtaText}>立即发布</Text>
              </Pressable>
            </View>
          )
        }
        renderItem={({ item }) => (
          <View style={isMine ? styles.singleCell : styles.cardCell}>
            {renderCard(item)}
            {raw !== "errand" && raw !== "lost" && raw !== "treehole" ? <Text style={{ color: colors.textSecondary, backgroundColor: colors.surfaceMuted, fontSize: fontSize.caption, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, marginTop: spacing.xs, alignSelf: "flex-start" }}>{describeFeaturePost({ id: item.contentId, type: raw, status: item.status ?? "", title: item.title, summary: item.summary, featureData: item.featureData ?? {} }).statusLabel}</Text> : null}
          </View>
        )}
      />

      <View style={[styles.publishBar, { paddingBottom: insets.bottom + spacing.sm }]}>
        <Pressable
          onPress={openComposer}
          accessibilityRole="button"
          accessibilityLabel={`发布${theme.title}内容`}
          style={({ pressed }) => [
            styles.publishButton,
            pressed && { opacity: 0.85 },
          ]}
        >
          <AppIcon name="add" size={22} color={colors.brandForeground} />
          <Text style={styles.publishButtonText}>发布</Text>
        </Pressable>
      </View>

    </View>
  );
}

/* ----------------------------------------------------------- cards --- */

function MarketProductCard({ post, onPress }: { post: ContentViewModel; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();

  const fd = post.featureData ?? {};
  const price = post.marketPricing?.sale || String(fd.price ?? "");
  const condition = String(fd.condition ?? "");
  const location = String(fd.location ?? "");
  const cover = pickMediaUrl(post.bodyMedia?.[0] ?? post.media?.[0]);
  return (
    <Pressable
      onPress={() => {
        hapticLight();
        onPress();
      }}
      style={({ pressed }) => [styles.productCard, pressed && { opacity: 0.9 }]}
    >
      <View style={styles.productCover}>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.productImg} contentFit="cover" transition={120} />
        ) : (
          <View style={[styles.productPlaceholder, { backgroundColor: "#FBEBD8" }]}>
            <AppIcon name="shirt-outline" size={26} color="#E8913A" />
          </View>
        )}
        {condition ? <View style={styles.condPill}><Text style={styles.condPillText}>{condition}</Text></View> : null}
      </View>
      <View style={styles.productBody}>
        <Text style={styles.productPrice} numberOfLines={1}>
          <Text style={styles.productYuan}>¥</Text> {price.replace(/^¥/, "")}
        </Text>
        <Text style={styles.productTitle} numberOfLines={1}>{post.title}</Text>
        <View style={styles.productMetaRow}>
          {location ? (
            <View style={styles.productMeta}>
              <AppIcon name="location-outline" size={11} color={colors.textTertiary} />
              <Text style={styles.productMetaText} numberOfLines={1}>{location}</Text>
            </View>
          ) : null}
          <View style={styles.sellerRow}>
            <Text style={styles.sellerName} numberOfLines={1}>{post.author.name}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

function BuddyCard({
  post,
  onPress,
  onJoin,
}: {
  post: ContentViewModel;
  onPress: () => void;
  onJoin: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const fd = post.featureData ?? {};
  const time = fd.expectedStartAt || fd.time ? formatCampusDateTime(String(fd.expectedStartAt ?? fd.time)) : "";
  const place = String(fd.location ?? "");
  const headcount = String(fd.headcount ?? "");
  const cover = pickMediaUrl(post.bodyMedia?.[0] ?? post.media?.[0]);
  return (
    <Pressable
      onPress={() => {
        hapticLight();
        onPress();
      }}
      style={({ pressed }) => [styles.buddyCard, pressed && { opacity: 0.9 }]}
    >
      <View style={styles.buddyCover}>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.buddyImg} contentFit="cover" transition={120} />
        ) : (
          <View style={[styles.buddyPlaceholder, { backgroundColor: "#D6F3F0" }]}>
            <AppIcon name="people-outline" size={26} color="#14B8A6" />
          </View>
        )}
        <View style={styles.buddyCatPill}><Text style={styles.buddyCatText}>搭子</Text></View>
      </View>
      <View style={styles.buddyBody}>
        <Text style={styles.buddyTitle} numberOfLines={2}>{post.title}</Text>
        {time ? (
          <View style={styles.buddyRow}>
            <AppIcon name="time-outline" size={12} color={colors.textTertiary} />
            <Text style={styles.buddyRowText} numberOfLines={1}>{time}</Text>
          </View>
        ) : null}
        {place ? (
          <View style={styles.buddyRow}>
            <AppIcon name="location-outline" size={12} color={colors.textTertiary} />
            <Text style={styles.buddyRowText} numberOfLines={1}>{place}</Text>
          </View>
        ) : null}
        {headcount ? <Text style={styles.buddyRowText}>招募人数 · {headcount}</Text> : null}
        <Pressable
          onPress={onJoin}
          style={styles.joinBtn}
          accessibilityRole="button"
        >
          <Text style={styles.joinBtnText}>
            查看参与方式
          </Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

function GenericFeatureCard({
  post,
  accent,
  onPress,
}: {
  post: ContentViewModel;
  accent: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const cover = pickMediaUrl(post.bodyMedia?.[0] ?? post.media?.[0]);
  return (
    <Pressable
      onPress={() => {
        hapticLight();
        onPress();
      }}
      style={({ pressed }) => [styles.genericCard, pressed && { opacity: 0.9 }]}
    >
      {cover ? (
        <Image source={{ uri: cover }} style={styles.genericImg} contentFit="cover" transition={120} />
      ) : (
        <View style={[styles.genericCover, { backgroundColor: `${accent}1A` }]}>
          <AppIcon name="ellipse" size={18} color={accent} />
        </View>
      )}
      <Text style={styles.genericTitle} numberOfLines={2}>{post.title}</Text>
      <Text style={styles.genericMeta} numberOfLines={1}>
        {post.author.name} · {formatRelativeTime(post.createdAtIso)}
      </Text>
    </Pressable>
  );
}

/* ------------------------------------------------------------- W3-B cards --- */

function ErrandCard({
  post,
  tone,
  status,
  onPress,
}: {
  post: ContentViewModel;
  tone: string;
  status?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const d = errandDerived(post);
  const statusLabel = describeFeaturePost({ id: post.contentId, type: "errand", status: status ?? "", title: post.title, summary: post.summary, featureData: post.featureData ?? {} }).statusLabel;
  const statusColor = status === "completed" ? "#16A34A" : status === "in_progress" ? "#3B82F6" : "#B45309";
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.bCard, pressed && { opacity: 0.92 }]} accessibilityRole="button">
      <View style={styles.bHeadRow}>
        <View style={[styles.bTypeTile, { backgroundColor: `${tone}1A` }]}>
          <AppIcon name="construct-outline" size={17} color={tone} />
        </View>
        <Text style={styles.bTitle} numberOfLines={1}>{post.title}</Text>
        {d.urgent ? (
          <View style={[styles.bPill, { backgroundColor: "#FDECEC" }]}>
            <Text style={[styles.bPillText, { color: "#C23B42" }]}>紧急</Text>
          </View>
        ) : null}
        <View style={[styles.bPill, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.bPillText, { color: statusColor }]}>{statusLabel}</Text>
        </View>
      </View>
      <View style={styles.bMetaGrid}>
        {d.location ? <BMeta icon="location-outline" text={d.location} /> : null}
        {d.deadline ? <BMeta icon="time-outline" text={`期望 ${d.deadline}`} /> : null}
        {d.reward ? <BMeta icon="gift-outline" text={`报酬：${d.reward}`} accent={tone} /> : null}
      </View>
      <View style={styles.bAuthorRow}>
        <Avatar uri={post.author.avatarUrl} initials={post.author.initials} size={22} />
        <Text style={styles.bAuthorName} numberOfLines={1}>{post.author.name}</Text>
        <Text style={styles.bAuthorTime}>{formatRelativeTime(post.createdAtIso)}</Text>
      </View>
    </Pressable>
  );
}

function SkillCard({
  post,
  tone,
  onPress,
}: {
  post: ContentViewModel;
  tone: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const skills = post.tags.slice(0, 4);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.bCard, pressed && { opacity: 0.92 }]} accessibilityRole="button">
      <View style={styles.skillTopRow}>
        <Avatar uri={post.author.avatarUrl} initials={post.author.initials} size={48} accentColor={tone} />
        <View style={{ flex: 1 }}>
          <View style={styles.skillNameRow}>
            <Text style={styles.skillName} numberOfLines={1}>{post.author.name}</Text>
            {post.author.verified ? (
              <AppIcon name="checkmark-circle" size={15} color="#3B82F6" />
            ) : null}
          </View>
          <Text style={styles.skillBio} numberOfLines={1}>{post.summary || post.title}</Text>
        </View>
        <View style={[styles.bookBtn, { backgroundColor: `${tone}1A` }]}>
          <Text style={[styles.bookBtnText, { color: tone }]}>预约</Text>
        </View>
      </View>
      {skills.length > 0 ? (
        <View style={styles.tagRow}>
          {skills.map((t) => (
            <View key={t} style={[styles.tagPill, { backgroundColor: `${tone}1A` }]}>
              <Text style={[styles.tagPillText, { color: tone }]} numberOfLines={1}>{t}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

function LostCard({
  post,
  tone,
  resolved,
  onPress,
}: {
  post: ContentViewModel;
  tone: string;
  resolved: "found" | null;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const info = lostDerived(post);
  const cover = pickMediaUrl(post.bodyMedia?.[0] ?? post.media?.[0]);
  const isFound = info.side === "found";
  const statusLabel =
    describeFeaturePost({ id: post.contentId, type: "lost", status: post.status ?? "", title: post.title, summary: post.summary, featureData: post.featureData ?? {} }).statusLabel;
  const statusColor = resolved ? "#16A34A" : isFound ? "#1D5FD6" : "#B45309";
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.bCard, pressed && { opacity: 0.92 }]} accessibilityRole="button">
      <View style={styles.lostRow}>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.lostCover} contentFit="cover" transition={120} />
        ) : (
          <View style={[styles.lostCover, styles.lostCoverPh, { backgroundColor: `${tone}1A` }]}>
            <AppIcon name={isFound ? "cube-outline" : "search-outline"} size={24} color={tone} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <View style={styles.lostLabelRow}>
            <View style={[styles.bPill, { backgroundColor: isFound ? "#EAF1FE" : "#FDECEC" }]}>
              <Text style={[styles.bPillText, { color: isFound ? "#1D5FD6" : "#C23B42" }]}>
                {isFound ? "招领" : "寻物"}
              </Text>
            </View>
            <View style={[styles.bPill, { backgroundColor: colors.surfaceMuted }]}>
              <Text style={[styles.bPillText, { color: statusColor }]}>{statusLabel}</Text>
            </View>
          </View>
          <Text style={styles.bTitle} numberOfLines={1}>{post.title}</Text>
          {info.location ? <BMeta icon="location-outline" text={info.location} /> : null}
          {info.time ? <BMeta icon="time-outline" text={info.time} /> : null}
        </View>
      </View>
      <View style={styles.bAuthorRow}>
        <Avatar uri={post.author.avatarUrl} initials={post.author.initials} size={22} />
        <Text style={styles.bAuthorName} numberOfLines={1}>{post.author.name}</Text>
        <Text style={styles.bAuthorTime}>{formatRelativeTime(post.createdAtIso)}</Text>
      </View>
    </Pressable>
  );
}

function TreeholeCard({
  post,
  onPress,
}: {
  post: ContentViewModel;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const tone = contentKindsDark.treehole;

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.bCard, styles.thCard, { borderLeftColor: tone.ink }, pressed && { opacity: 0.92 }]} accessibilityRole="button">
      <View style={styles.thLabelRow}>
        <View style={[styles.bPill, { backgroundColor: tone.soft }]}>
          <Text style={[styles.bPillText, { color: tone.ink }]}>匿名</Text>
        </View>
        <Text style={styles.thTime}>{formatRelativeTime(post.createdAtIso)}</Text>
      </View>
      <Text style={styles.thTitle} numberOfLines={2}>{post.title}</Text>
      <Text style={styles.thBody} numberOfLines={3}>{post.summary || post.body}</Text>
      <View style={styles.thFoot}>
        <View style={styles.thStat}>
          <AppIcon name="chatbubble-outline" size={14} color={colors.letterMuted} />
          <Text style={styles.thStatText}>{post.interaction.commentCount}</Text>
        </View>
        <View style={styles.thStat}>
          <AppIcon name="heart-outline" size={14} color={colors.letterMuted} />
          <Text style={styles.thStatText}>{post.interaction.likeCount}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function BMeta({ icon, text, accent }: { icon: string; text: string; accent?: string }) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.bMetaRow}>
      <AppIcon name={icon} size={13} color={accent ?? colors.textTertiary} />
      <Text style={[styles.bMetaText, accent ? { color: "#1D5FD6", fontWeight: "600" } : null]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  feed: { flex: 1 },
  singleCell: { marginBottom: spacing.md },

  // W3-B shared card
  bCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.md + 2,
  },
  bHeadRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  bTypeTile: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  bTitle: { flex: 1, fontSize: 16, lineHeight: 21, fontWeight: "800", color: colors.text },
  bPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  bPillText: { fontSize: 11, fontWeight: "700" },
  bMetaGrid: { marginTop: spacing.sm, gap: 5 },
  bMetaRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  bMetaText: { fontSize: fontSize.caption, color: colors.textSecondary, flex: 1 },
  bAuthorRow: { marginTop: spacing.sm + 2, flexDirection: "row", alignItems: "center", gap: 7 },
  bAuthorName: { flex: 1, fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "600" },
  bAuthorTime: { fontSize: fontSize.caption, color: colors.textTertiary },

  skillTopRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2 },
  skillNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  skillName: { fontSize: 15, fontWeight: "800", color: colors.text, flex: 1 },
  skillBio: { marginTop: 2, fontSize: fontSize.caption, color: colors.textSecondary },
  bookBtn: { paddingHorizontal: spacing.md, paddingVertical: 7, borderRadius: radius.pill },
  bookBtnText: { fontSize: fontSize.footnote, fontWeight: "700" },
  tagRow: { marginTop: spacing.sm, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tagPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  tagPillText: { fontSize: 11, fontWeight: "600" },

  lostRow: { flexDirection: "row", gap: spacing.md },
  lostCover: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.skeleton },
  lostCoverPh: { alignItems: "center", justifyContent: "center" },
  lostLabelRow: { flexDirection: "row", gap: 6, marginBottom: 4 },

  thCard: { backgroundColor: colors.letter, borderColor: colors.letter, borderLeftWidth: 3 },
  thLabelRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, alignItems: "center", justifyContent: "space-between" },
  thTime: { fontSize: 11, color: colors.letterMuted },
  thTitle: { marginTop: spacing.sm, fontSize: 16, fontWeight: "700", color: colors.letterForeground },
  thBody: { marginTop: 4, fontSize: fontSize.body, lineHeight: 22, color: colors.letterForeground },
  thFoot: { marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(228, 233, 241, 0.1)", flexDirection: "row", gap: spacing.md },
  thStat: { flexDirection: "row", alignItems: "center", gap: 4 },
  thStatText: { fontSize: 12, color: colors.letterMuted, fontWeight: "600" },

  emptyCta: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
  },
  emptyCtaText: { color: "#fff", fontSize: fontSize.footnote, fontWeight: "700" },

  publishBar: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSoft,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    alignItems: "flex-end",
  },
  publishButton: {
    backgroundColor: colors.brand,
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    gap: spacing.xs,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  publishButtonText: { color: colors.brandForeground, fontSize: fontSize.body, fontWeight: "700" },
  headerBand: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  headerTitle: { fontSize: fontSize.title, fontWeight: "800", color: "#fff" },
  countPill: {
    backgroundColor: "rgba(255,255,255,0.22)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  countPillText: { fontSize: 11, fontWeight: "700", color: "#fff" },
  headerSub: { marginTop: 2, fontSize: fontSize.caption, color: "rgba(255,255,255,0.85)" },
  filterRow: { flexDirection: "row", gap: spacing.xs, marginTop: spacing.md },
  filterChip: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  filterChipActive: { backgroundColor: "#fff" },
  filterChipIdle: { backgroundColor: "rgba(255,255,255,0.18)" },
  filterChipText: { fontSize: fontSize.caption, color: "rgba(255,255,255,0.9)" },
  filterChipTextActive: { color: "#2A2F33", fontWeight: "700" },
  columnWrap: { gap: spacing.md },
  cardCell: { flex: 1 },
  emptyBox: { alignItems: "center", paddingVertical: spacing.xxl * 1.5 },
  emptyTitle: { marginTop: spacing.sm, fontSize: fontSize.body, fontWeight: "700", color: colors.text },
  emptySub: { marginTop: 4, fontSize: fontSize.caption, color: colors.textTertiary },

  // market product card
  productCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  productCover: { aspectRatio: 1, backgroundColor: colors.skeleton },
  productImg: { width: "100%", height: "100%" },
  productPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  condPill: {
    position: "absolute",
    left: 8,
    bottom: 8,
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  condPillText: { fontSize: 10, fontWeight: "700", color: "#8a5a1e" },
  productBody: { padding: spacing.sm },
  productPrice: { fontSize: fontSize.bodyLarge, fontWeight: "800", color: "#E8913A" },
  productYuan: { fontSize: fontSize.footnote, fontWeight: "700" },
  productTitle: { marginTop: 2, fontSize: fontSize.footnote, color: colors.text },
  productMetaRow: { marginTop: spacing.xs, gap: 2 },
  productMeta: { flexDirection: "row", alignItems: "center", gap: 3 },
  productMetaText: { fontSize: 10, color: colors.textTertiary, flex: 1 },
  sellerRow: { flexDirection: "row", alignItems: "center" },
  sellerName: { fontSize: 10, color: colors.textSecondary },

  // buddy card
  buddyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  buddyCover: { aspectRatio: 1.3, backgroundColor: colors.skeleton },
  buddyImg: { width: "100%", height: "100%" },
  buddyPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  buddyCatPill: {
    position: "absolute",
    left: 8,
    top: 8,
    backgroundColor: "rgba(20,184,166,0.95)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  buddyCatText: { fontSize: 10, fontWeight: "700", color: "#fff" },
  buddyBody: { padding: spacing.sm },
  buddyTitle: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.text, lineHeight: 20 },
  buddyRow: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 4 },
  buddyRowText: { fontSize: 10, color: colors.textSecondary, flex: 1 },
  progressTrack: {
    marginTop: spacing.xs,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceMuted,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 2 },
  joinBtn: {
    marginTop: spacing.sm,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: "#14B8A6",
    alignItems: "center",
    justifyContent: "center",
  },
  joinBtnDone: { backgroundColor: colors.surfaceMuted },
  joinBtnText: { fontSize: fontSize.caption, fontWeight: "700", color: "#fff" },
  joinBtnTextDone: { color: colors.textSecondary },

  // generic
  genericCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
  },
  genericCover: {
    aspectRatio: 1.6,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  genericImg: { width: "100%", aspectRatio: 1.6, borderRadius: radius.md, marginBottom: spacing.sm },
  genericTitle: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.text, lineHeight: 20 },
  genericMeta: { marginTop: 4, fontSize: 10, color: colors.textTertiary },
  });
}
