import { AppIcon } from "@/components/AppIcon";
import { useMemo, useState } from "react";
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

import type { RelationshipItem } from "@/api/types";
import { useAuth } from "@/auth/auth-context";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Avatar } from "@/components/ui";
import { useRelationships } from "@/hooks/queries";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";

/**
 * Real contact picker backed by the people the viewer follows. Used by the
 * messages "contacts" tab and the new-DM screen. Tapping a row starts (or
 * reopens) a direct conversation via onPick.
 */
export function ContactPicker({
  onPick,
  busyId,
}: {
  onPick: (contact: RelationshipItem) => void;
  busyId?: string | null;
}) {
  const { session } = useAuth();
  const myId = session?.user.id ?? "";
  const query = useRelationships(myId, "following");
  const [keyword, setKeyword] = useState("");

  const items = useMemo(() => {
    const list = query.data?.items ?? [];
    const key = keyword.trim().toLowerCase();
    if (!key) return list;
    return list.filter(
      (item) =>
        item.nickname.toLowerCase().includes(key) ||
        (item.handle ?? "").toLowerCase().includes(key),
    );
  }, [query.data?.items, keyword]);

  if (!myId) return null;
  if (query.isLoading) return <LoadingState label="正在加载联系人…" />;
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;

  const renderItem = ({ item }: ListRenderItemInfo<RelationshipItem>) => {
    const busy = busyId === item.userId;
    return (
      <Pressable
        onPress={() => onPick(item)}
        disabled={Boolean(busyId)}
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        accessibilityRole="button"
        accessibilityLabel={`给 ${item.nickname} 发私信`}
      >
        <Avatar uri={item.avatarUrl} initials={item.initials} size={46} />
        <View style={styles.rowText}>
          <Text style={styles.name} numberOfLines={1}>
            {item.nickname}
          </Text>
          {item.handle ? (
            <Text style={styles.handle} numberOfLines={1}>
              @{item.handle}
            </Text>
          ) : null}
        </View>
        {busy ? (
          <ActivityIndicator size="small" color={colors.brand} />
        ) : (
          <View style={styles.dmBtn}>
            <AppIcon name="chatbubble-ellipses-outline" size={18} color={colors.brand} />
            <Text style={styles.dmText}>私信</Text>
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.userId}
      renderItem={renderItem}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.listContent}
      ListHeaderComponent={
        <View style={styles.searchWrap}>
          <AppIcon name="search" size={17} color={colors.textTertiary} />
          <TextInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索关注的同学"
            placeholderTextColor={colors.textTertiary}
            style={styles.searchInput}
            returnKeyType="search"
          />
          {keyword ? (
            <Pressable onPress={() => setKeyword("")} hitSlop={8} accessibilityLabel="清除搜索">
              <AppIcon name="close-circle" size={17} color={colors.textTertiary} />
            </Pressable>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        keyword ? (
          <EmptyState icon="search-outline" title="没有匹配的同学" description="换个关键词试试。" />
        ) : (
          <EmptyState
            icon="people-outline"
            title="还没有可私信的联系人"
            description="先在同学主页关注对方，即可在这里发起私信。"
          />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  listContent: { padding: spacing.md, gap: 0 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    paddingHorizontal: spacing.lg,
    height: 42,
    marginBottom: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, fontSize: fontSize.body, color: colors.text, padding: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.lg,
  },
  rowPressed: { backgroundColor: colors.surfaceMuted },
  rowText: { flex: 1 },
  name: { fontSize: fontSize.body, fontWeight: "600", color: colors.text },
  handle: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
  dmBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.brandSoft,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  dmText: { fontSize: fontSize.caption, fontWeight: "700", color: colors.brand },
});
