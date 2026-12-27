import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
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
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQueryClient } from "@tanstack/react-query";

import type { RelationshipItem } from "@/api/types";
import { profilesApi } from "@/api/endpoints";
import { EmptyState, LoadingState } from "@/components/states";
import { useRelationships } from "@/hooks/queries";
import { hapticSelection } from "@/lib/haptics";
import { resolveMediaUrl } from "@/lib/media";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;
type RelationshipsRoute = RouteProp<RootStackParamList, "Relationships">;

const TABS = [
  { key: "following", label: "关注" },
  { key: "followers", label: "粉丝" },
] as const;

type Tab = (typeof TABS)[number]["key"];

/**
 * W9 follow / fans list for a profile, with an optimistic follow toggle that
 * rolls back on failure. W9 adds a top search filter, the bio line and a
 * 互相关注 pill (followsYou). Backed by `/api/profiles/:id/relationships`.
 */
export function RelationshipsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { params } = useRoute<RelationshipsRoute>();
  const queryClient = useQueryClient();
  const styles = useStyles();
  const colors = useColors();

  const [tab, setTab] = useState<Tab>(params.type ?? "following");
  const [query, setQuery] = useState("");
  const relationships = useRelationships(params.userId, tab);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

  const all = relationships.data?.items ?? [];
  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (it) =>
        it.nickname.toLowerCase().includes(q) ||
        (it.handle ?? "").toLowerCase().includes(q),
    );
  }, [all, query]);

  const toggleFollow = useCallback(
    async (item: RelationshipItem) => {
      const id = item.userId;
      if (pendingIds.has(id)) return;
      const next = !item.following;

      const patch = (following: boolean) =>
        queryClient.setQueryData(["relationships", params.userId, tab], (current: unknown) => {
          if (!current || typeof current !== "object") return current;
          const page = current as { items?: RelationshipItem[] };
          if (!page.items) return current;
          return {
            ...(current as object),
            items: page.items.map((row) => (row.userId === id ? { ...row, following } : row)),
          };
        });

      patch(next);
      setPendingIds((set) => new Set(set).add(id));
      try {
        const result = await profilesApi.follow(id, next ? "follow" : "unfollow");
        patch(result.following);
      } catch {
        patch(item.following);
      } finally {
        setPendingIds((set) => {
          const nextSet = new Set(set);
          nextSet.delete(id);
          return nextSet;
        });
      }
    },
    [pendingIds, queryClient, params.userId, tab],
  );

  const openProfile = useCallback(
    (item: RelationshipItem) => navigation.push("Profile", { userId: item.userId }),
    [navigation],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<RelationshipItem>) => (
      <PersonRow
        item={item}
        pending={pendingIds.has(item.userId)}
        onToggle={() => toggleFollow(item)}
        onPress={() => openProfile(item)}
      />
    ),
    [pendingIds, toggleFollow, openProfile],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.tabs}>
        {TABS.map((item) => {
          const active = item.key === tab;
          return (
            <Pressable
              key={item.key}
              onPress={() => {
                hapticSelection();
                setTab(item.key);
              }}
              style={styles.tabButton}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.label}</Text>
              {active ? <View style={styles.tabIndicator} /> : null}
            </Pressable>
          );
        })}
      </View>

      {/* search */}
      <View style={styles.searchWrap}>
        <AppIcon name="search" size={16} color={colors.textTertiary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="搜索昵称或 @handle"
          placeholderTextColor={colors.textTertiary}
          style={styles.searchInput}
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel="搜索"
        />
      </View>

      {relationships.isLoading ? (
        <LoadingState />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.userId}
          renderItem={renderItem}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            <EmptyState
              icon="people-outline"
              title={
                query
                  ? "没有匹配的同学"
                  : tab === "following"
                    ? "还没有关注任何人"
                    : "还没有粉丝"
              }
            />
          }
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
        />
      )}
    </View>
  );
}

function PersonRow({
  item,
  pending,
  onToggle,
  onPress,
}: {
  item: RelationshipItem;
  pending: boolean;
  onToggle: () => void;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const avatar = resolveMediaUrl(item.avatarUrl);
  const mutual = item.followsYou && item.following;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
    >
      {avatar ? (
        <Image
          source={{ uri: avatar }}
          style={styles.avatar}
          contentFit="cover"
          transition={150}
          cachePolicy="memory-disk"
        />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback]}>
          <Text style={styles.avatarInitials}>{item.initials.slice(0, 2)}</Text>
        </View>
      )}
      <View style={styles.rowText}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {item.nickname}
          </Text>
          {mutual ? (
            <View style={styles.mutualPill}>
              <Text style={styles.mutualText}>互相关注</Text>
            </View>
          ) : null}
        </View>
        {item.handle ? (
          <Text style={styles.handle} numberOfLines={1}>
            @{item.handle}
          </Text>
        ) : null}
        {item.bio ? (
          <Text style={styles.bio} numberOfLines={1}>
            {item.bio}
          </Text>
        ) : null}
      </View>
      <Pressable
        onPress={onToggle}
        disabled={pending}
        style={({ pressed }) => [
          styles.followButton,
          item.following && styles.followButtonActive,
          pressed && styles.followButtonPressed,
        ]}
        accessibilityRole="button"
      >
        {pending ? (
          <ActivityIndicator size="small" color={item.following ? colors.text : colors.textInverse} />
        ) : (
          <Text style={[styles.followLabel, item.following && styles.followLabelActive]}>
            {item.following ? "已关注" : "关注"}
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
    tabs: {
      flexDirection: "row",
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    tabButton: { marginRight: spacing.xl, paddingVertical: spacing.sm, alignItems: "center" },
    tabLabel: { fontSize: fontSize.body, fontWeight: "500", color: colors.textSecondary },
    tabLabelActive: { color: colors.text, fontWeight: "700" },
    tabIndicator: {
      marginTop: spacing.xs,
      height: 3,
      width: 20,
      borderRadius: radius.pill,
      backgroundColor: colors.brand,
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
    searchInput: {
      flex: 1,
      fontSize: fontSize.footnote,
      color: colors.text,
      padding: 0,
    },
    listContent: { paddingTop: spacing.sm, paddingBottom: spacing.xl },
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
    separator: { height: 0 },
    avatar: { width: 44, height: 44, borderRadius: 22 },
    avatarFallback: { backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" },
    avatarInitials: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.brand },
    rowText: { flex: 1, marginLeft: spacing.md, marginRight: spacing.sm },
    nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    name: { fontSize: fontSize.body, fontWeight: "600", color: colors.text },
    mutualPill: {
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: radius.sm,
    },
    mutualText: { fontSize: fontSize.badge, fontWeight: "700", color: colors.textSecondary },
    handle: { marginTop: 1, fontSize: fontSize.caption, color: colors.textTertiary },
    bio: { marginTop: 2, fontSize: fontSize.caption, color: colors.textSecondary, lineHeight: lineHeight.caption + 2 },
    followButton: {
      minWidth: 72,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs + 1,
      borderRadius: radius.pill,
      backgroundColor: colors.brand,
      alignItems: "center",
      justifyContent: "center",
    },
    followButtonActive: { backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
    followButtonPressed: { opacity: 0.85 },
    followLabel: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.textInverse },
    followLabelActive: { color: colors.text },
  });
}
