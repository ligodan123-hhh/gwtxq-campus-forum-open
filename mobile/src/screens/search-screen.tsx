import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useCallback, useState } from "react";
import {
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

import type { SearchResult } from "@/api/types";
import { EmptyState, LoadingState } from "@/components/states";
import { useSearch } from "@/hooks/queries";
import { openResolvedTarget, resolveHref } from "@/lib/navigation";
import { resolveMediaUrl } from "@/lib/media";
import { keyboardAppearance } from "@/lib/haptics";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

const TABS = [
  { key: "all", label: "全部" },
  { key: "post", label: "帖子" },
  { key: "user", label: "用户" },
  { key: "circle", label: "圈子" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

/**
 * Search across posts, users and circles.
 *
 * Search is a single server call (`/api/search`) so switching tabs never
 * re-fetches — the query just re-filters the same result set by `type`.
 */
export function SearchScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);
  const [input, setInput] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [tab, setTab] = useState<TabKey>("all");

  const query = submitted.trim();
  const search = useSearch(query, tab);

  const submit = useCallback(() => {
    const next = input.trim();
    setSubmitted(next);
  }, [input]);

  const openResult = useCallback(
    (result: SearchResult) => {
      openResolvedTarget(navigation, resolveHref(result.href));
    },
    [navigation],
  );

  const results = search.data?.items ?? [];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.searchBar}>
        <AppIcon name="search-outline" size={18} color={colors.textTertiary} />
        <TextInput
          value={input}
          onChangeText={setInput}
          onSubmitEditing={submit}
          returnKeyType="search"
          placeholder="搜索帖子、用户、圈子"
          placeholderTextColor={colors.textTertiary}
          cursorColor={colors.brand}
          keyboardAppearance={keyboard}
          style={styles.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          autoFocus
          accessibilityLabel="搜索"
        />
        {input.length > 0 ? (
          <Pressable onPress={() => setInput("")} hitSlop={8}>
            <AppIcon name="close-circle" size={16} color={colors.textTertiary} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.tabs}>
        {TABS.map((item) => {
          const active = item.key === tab;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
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

      {query.length === 0 ? (
        <EmptyState
          icon="search-outline"
          title="搜索校园同学圈"
          description="输入关键词，查找校园里的帖子、同学和圈子。"
        />
      ) : search.isLoading ? (
        <LoadingState label="正在搜索…" />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => `${item.type}-${item.id}`}
          renderItem={({ item }: ListRenderItemInfo<SearchResult>) => (
            <ResultRow item={item} onPress={() => openResult(item)} />
          )}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            <EmptyState
              icon="search-outline"
              title="没有找到相关内容"
              description="换个关键词试试，或者去圈子里看看同学们正在聊什么。"
            />
          }
          contentContainerStyle={styles.listContent}
        />
      )}
    </View>
  );
}

function ResultRow({ item, onPress }: { item: SearchResult; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const avatar = resolveMediaUrl(item.avatarUrl);
  const icon =
    item.type === "circle" ? "people-outline" : item.type === "user" ? "person-outline" : "document-text-outline";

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
          <AppIcon name={icon} size={20} color={colors.brand} />
        </View>
      )}
      <View style={styles.rowText}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {item.title}
          </Text>
          {item.badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{item.badge}</Text>
            </View>
          ) : null}
        </View>
        {item.subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {item.subtitle}
          </Text>
        ) : null}
      </View>
      <AppIcon name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  searchInput: {
    flex: 1,
    fontSize: fontSize.body,
    color: colors.text,
    paddingVertical: 0,
  },
  tabs: {
    flexDirection: "row",
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tabButton: {
    marginRight: spacing.xl,
    paddingVertical: spacing.sm,
    alignItems: "center",
  },
  tabLabel: {
    fontSize: fontSize.body,
    fontWeight: "500",
    color: colors.textSecondary,
  },
  tabLabelActive: { color: colors.text, fontWeight: "700" },
  tabIndicator: {
    marginTop: spacing.xs,
    height: 3,
    width: 20,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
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
  avatar: { width: 44, height: 44, borderRadius: radius.md },
  avatarFallback: {
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1, marginLeft: spacing.md, marginRight: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flexShrink: 1, fontSize: fontSize.body, fontWeight: "600", color: colors.text },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.brandSoft,
  },
  badgeText: { fontSize: 10, color: colors.brand, fontWeight: "600" },
  subtitle: { marginTop: 2, fontSize: fontSize.footnote, color: colors.textSecondary },
  });
}
