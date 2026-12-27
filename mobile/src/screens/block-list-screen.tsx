import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { confirm } from "@/components/feedback";
import { Avatar } from "@/components/ui";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { useBlocks, useUnblock } from "@/hooks/queries";
import type { BlockedUser } from "@/api/types";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

export function BlockListScreen() {
  const insets = useSafeAreaInsets();
  const blocks = useBlocks();
  const unblock = useUnblock();
  const styles = useStyles();

  async function confirmUnblock(user: BlockedUser) {
    const ok = await confirm({
      title: "解除拉黑",
      message: `解除后，${user.nickname} 可以再次与你互动。`,
      confirmLabel: "解除",
    });
    if (ok) void unblock.mutateAsync(user.userId).catch(() => undefined);
  }

  if (blocks.isLoading) return <LoadingState label="正在加载黑名单…" />;
  if (blocks.isError) {
    return (
      <ErrorState
        message={(blocks.error as Error).message}
        onRetry={() => void blocks.refetch()}
      />
    );
  }

  const data = blocks.data ?? [];

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={{
        flexGrow: 1,
        padding: spacing.lg,
        paddingBottom: insets.bottom + spacing.xxl,
      }}
      data={data}
      keyExtractor={(item) => item.userId}
      ListEmptyComponent={
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="hand-left-outline"
            title="还没有拉黑任何人"
            description="拉黑后，对方将无法与你互动；你可以随时在这里解除。"
          />
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Avatar initials={item.initials || item.nickname.slice(0, 1)} size={42} />
          <Text style={styles.name} numberOfLines={1}>
            {item.nickname}
          </Text>
          <Pressable
            onPress={() => confirmUnblock(item)}
            disabled={unblock.isPending}
            style={({ pressed }) => [styles.unblockButton, pressed && styles.unblockPressed]}
            accessibilityRole="button"
            accessibilityLabel={`解除拉黑 ${item.nickname}`}
          >
            <Text style={styles.unblockText}>解除拉黑</Text>
          </Pressable>
        </View>
      )}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
    />
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  emptyWrap: { flex: 1, justifyContent: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
  },
  separator: { height: spacing.sm },
  name: { flex: 1, fontSize: fontSize.body, color: colors.text, fontWeight: "600" },
  unblockButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  unblockPressed: { backgroundColor: colors.surfaceMuted },
  unblockText: { fontSize: fontSize.footnote, color: colors.textSecondary },
  });
}
