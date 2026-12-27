import { AppIcon } from "@/components/AppIcon";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { RelationshipItem } from "@/api/types";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Avatar } from "@/components/ui";
import { useRelationships } from "@/hooks/queries";
import { useAuth } from "@/auth/auth-context";
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Section = { title: string; data: RelationshipItem[] };

/**
 * Contacts tab (2.0).
 *
 * The people the viewer follows, grouped by the leading character of their
 * initials. A search box filters in place, a "新的朋友" entry sits at the top,
 * and every row exposes a prominent 发消息 button that starts (or reopens) a
 * direct conversation.
 */
export function ContactsTab({
  onPick,
  busyId,
}: {
  onPick: (contact: RelationshipItem) => void;
  busyId?: string | null;
}) {
  const { session } = useAuth();
  const navigation = useNavigation<Nav>();
  const myId = session?.user.id ?? "";
  const query = useRelationships(myId, "following");
  const [keyword, setKeyword] = useState("");

  const sections = useMemo<Section[]>(() => {
    const list = query.data?.items ?? [];
    const key = keyword.trim().toLowerCase();
    const filtered = key
      ? list.filter(
          (item) =>
            item.nickname.toLowerCase().includes(key) ||
            (item.handle ?? "").toLowerCase().includes(key),
        )
      : list;

    const groups = new Map<string, RelationshipItem[]>();
    for (const item of filtered) {
      const head = (item.initials || item.nickname || "#").trim().charAt(0).toUpperCase();
      const bucket = groups.get(head) ?? [];
      bucket.push(item);
      groups.set(head, bucket);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b, "zh-Hans-CN"))
      .map(([title, data]) => ({ title, data }));
  }, [query.data?.items, keyword]);

  if (!myId) return null;
  if (query.isLoading) return <LoadingState label="正在加载联系人…" />;
  if (query.isError) {
    return <ErrorState onRetry={() => void query.refetch()} />;
  }

  return (
    <SectionList
      sections={sections}
      keyExtractor={(item) => item.userId}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.listContent}
      ListHeaderComponent={
        <View>
          <View style={styles.searchWrap}>
            <AppIcon name="search" size={17} color={colors.textTertiary} />
            <TextInput
              value={keyword}
              onChangeText={setKeyword}
              placeholder="搜索同学"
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

          <Pressable
            onPress={() => navigation.navigate("NewMessage")}
            style={({ pressed }) => [styles.newFriendRow, pressed && styles.rowPressed]}
            accessibilityRole="button"
          >
            <View style={styles.newFriendIcon}>
              <AppIcon name="person-add" size={18} color={colors.brandInk} />
            </View>
            <Text style={styles.newFriendText}>新的朋友 / 消息请求</Text>
            <AppIcon name="chevron-forward" size={16} color={colors.textTertiary} />
          </Pressable>
        </View>
      }
      renderSectionHeader={({ section }) => (
        <Text style={styles.sectionTitle}>{section.title}</Text>
      )}
      renderItem={({ item }) => {
        const busy = busyId === item.userId;
        return (
          <Pressable
            onPress={() => onPick(item)}
            disabled={Boolean(busyId)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            accessibilityRole="button"
          >
            <Avatar uri={item.avatarUrl} initials={item.initials} size={44} />
            <View style={styles.rowText}>
              <Text style={styles.name} numberOfLines={1}>
                {item.nickname}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {item.bio ?? item.handle ? `@${item.handle ?? ""}` : "同学"}
              </Text>
            </View>
            {busy ? (
              <ActivityIndicator size="small" color={colors.brand} />
            ) : (
              <View style={styles.dmBtn}>
                <AppIcon name="chatbubble-ellipses" size={15} color={colors.brand} />
                <Text style={styles.dmText}>发消息</Text>
              </View>
            )}
          </Pressable>
        );
      }}
      ListEmptyComponent={
        keyword ? (
          <EmptyState icon="search-outline" title="没有匹配的同学" description="换个关键词试试。" />
        ) : (
          <EmptyState
            icon="people-outline"
            title="还没有联系人"
            description="先在同学主页关注对方，即可在这里发起私信。"
          />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: 120 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    height: 42,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, fontSize: fontSize.body, color: colors.text, padding: 0 },
  newFriendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSoft,
  },
  newFriendIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  newFriendText: { flex: 1, fontSize: fontSize.body, fontWeight: "600", color: colors.text },
  sectionTitle: {
    fontSize: fontSize.caption,
    fontWeight: "700",
    color: colors.textTertiary,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSoft,
  },
  rowPressed: { backgroundColor: colors.surfaceMuted },
  rowText: { flex: 1, minWidth: 0 },
  name: { fontSize: fontSize.body, fontWeight: "600", color: colors.text },
  sub: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
  dmBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.brandSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  dmText: { fontSize: fontSize.caption, fontWeight: "700", color: colors.brand },
});
