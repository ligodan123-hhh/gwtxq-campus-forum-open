import { AppIcon } from "@/components/AppIcon";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { NetworkPerson } from "@/api/endpoints";
import { profilesApi } from "@/api/endpoints";
import { EmptyState, LoadingState } from "@/components/states";
import { useNetworkRecommendations } from "@/hooks/queries";
import { hapticSelection } from "@/lib/haptics";
import { formatGrade } from "@/lib/format-grade";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * W11 同学校络（Network）— 对齐 Web /network。
 *
 * Reads `/api/network/recommendations` (同学推荐：按院系/专业/年级聚合，
 * 附带 reason / reasonKey / metric)，展示同学卡片并提供关注与私信入口。
 * 不收集真实姓名/学号，只用昵称 + 院系/年级展示。
 */
export function NetworkScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();
  const query = useNetworkRecommendations();

  const [filter, setFilter] = useState("");
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

  const all = query.data ?? [];
  const items = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (it) =>
        it.nickname.toLowerCase().includes(q) ||
        (it.college ?? "").toLowerCase().includes(q) ||
        (it.major ?? "").toLowerCase().includes(q),
    );
  }, [all, filter]);

  const toggleFollow = useCallback(async (person: NetworkPerson) => {
    const id = person.userId;
    if (pendingIds.has(id)) return;
    setPendingIds((set) => new Set(set).add(id));
    try {
      await profilesApi.follow(id, person.viewer?.following ? "unfollow" : "follow");
      // Refetch so the server-computed follow state is authoritative.
      await query.refetch();
    } catch {
      /* network errors surface via toast elsewhere; keep the row quiet */
    } finally {
      setPendingIds((set) => {
        const next = new Set(set);
        next.delete(id);
        return next;
      });
    }
  }, [pendingIds, query]);

  const openProfile = useCallback(
    (person: NetworkPerson) => navigation.push("Profile", { userId: person.userId }),
    [navigation],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<NetworkPerson>) => (
      <NetworkRow
        item={item}
        pending={pendingIds.has(item.userId)}
        onToggleFollow={() => toggleFollow(item)}
        onPress={() => openProfile(item)}
      />
    ),
    [pendingIds, toggleFollow, openProfile],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>同学校络</Text>
        <Text style={styles.subtitle}>按院系、专业、年级认识同校的你</Text>
      </View>

      <View style={styles.searchWrap}>
        <AppIcon name="search" size={16} color={colors.textTertiary} />
        <TextInput
          value={filter}
          onChangeText={setFilter}
          placeholder="搜索昵称 / 院系 / 专业"
          placeholderTextColor={colors.textTertiary}
          style={styles.searchInput}
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel="搜索同学"
        />
      </View>

      {query.isLoading ? (
        <LoadingState />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.userId}
          renderItem={renderItem}
          ListEmptyComponent={
            <EmptyState
              icon="people-outline"
              title={filter ? "没有匹配的同学" : "暂时没有推荐同学"}
            />
          }
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            all.length > 0 ? (
              <Text style={styles.sectionHint}>
                为你推荐 {all.length} 位同校同学
              </Text>
            ) : null
          }
        />
      )}
    </View>
  );
}

function NetworkRow({
  item,
  pending,
  onToggleFollow,
  onPress,
}: {
  item: NetworkPerson;
  pending: boolean;
  onToggleFollow: () => void;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const following = Boolean(item.viewer?.following);
  const meta = [item.college, item.major, formatGrade(item.year)]
    .filter(Boolean)
    .join(" · ");

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
    >
      <View style={[styles.avatar, styles.avatarFallback]}>
        <Text style={styles.avatarInitials}>{item.initials.slice(0, 2)}</Text>
      </View>
      <View style={styles.rowText}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {item.nickname}
          </Text>
          {item.campusVerified ? (
            <AppIcon name="school" size={13} color={colors.brand} />
          ) : null}
        </View>
        {meta ? (
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
        {item.reason ? (
          <Text style={styles.reason} numberOfLines={1}>
            {item.reason}
          </Text>
        ) : null}
      </View>
      <Pressable
        onPress={onToggleFollow}
        disabled={pending}
        style={({ pressed }) => [
          styles.followButton,
          following && styles.followButtonActive,
          pressed && styles.followButtonPressed,
        ]}
        accessibilityRole="button"
      >
        {pending ? (
          <ActivityIndicator size="small" color={following ? colors.text : colors.textInverse} />
        ) : (
          <Text style={[styles.followLabel, following && styles.followLabelActive]}>
            {following ? "已关注" : "关注"}
          </Text>
        )}
      </Pressable>
    </Pressable>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    title: { fontSize: fontSize.title, fontWeight: "700", color: colors.text },
    subtitle: {
      marginTop: 2,
      fontSize: fontSize.caption,
      color: colors.textSecondary,
    },
    searchWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      marginHorizontal: spacing.lg,
      marginTop: spacing.sm,
      paddingHorizontal: spacing.md,
      height: 38,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
    },
    searchInput: { flex: 1, fontSize: fontSize.footnote, color: colors.text, padding: 0 },
    listContent: { paddingTop: spacing.xs, paddingBottom: spacing.xl },
    sectionHint: {
      marginHorizontal: spacing.lg,
      marginBottom: spacing.xs,
      fontSize: fontSize.caption,
      color: colors.textTertiary,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      marginHorizontal: spacing.lg,
      marginVertical: spacing.xs,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    rowPressed: { backgroundColor: colors.surfaceMuted },
    avatar: { width: 44, height: 44, borderRadius: 22 },
    avatarFallback: {
      backgroundColor: colors.brandSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarInitials: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.brand },
    rowText: { flex: 1, marginLeft: spacing.md, marginRight: spacing.sm },
    nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    name: { fontSize: fontSize.body, fontWeight: "600", color: colors.text },
    meta: { marginTop: 1, fontSize: fontSize.caption, color: colors.textSecondary },
    reason: {
      marginTop: 2,
      fontSize: fontSize.caption,
      color: colors.brand,
      lineHeight: lineHeight.caption + 2,
    },
    followButton: {
      minWidth: 72,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs + 1,
      borderRadius: radius.pill,
      backgroundColor: colors.brand,
      alignItems: "center",
      justifyContent: "center",
    },
    followButtonActive: {
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
    },
    followButtonPressed: { opacity: 0.85 },
    followLabel: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.textInverse },
    followLabelActive: { color: colors.text },
  });
}
