import { AppIcon } from "@/components/AppIcon";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { confirm, toast } from "@/components/feedback";
import { EmptyState, LoadingState } from "@/components/states";
import { useLocalDrafts, type LocalDraft } from "@/hooks/use-local-drafts";
import { hapticMedium, hapticSelection } from "@/lib/haptics";
import { contentKindTone, contentKindLabel } from "@/theme/accent";
import { elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * W9 草稿箱.
 *
 * Backend only exposes GET /api/me/drafts (no POST/PATCH/DELETE), so this screen
 * lists the W2 AsyncStorage drafts (`campus.composer.drafts.v1`, max 20) and is
 * honest about it being device-local. Tapping a draft opens the composer with
 * `draftId` so ComposerSheet restores the form (see useLocalDrafts). Swipe-free
 * long-press / delete button removes a draft after confirm.
 */
export function DraftsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();
  const drafts = useLocalDrafts();

  const openDraft = useCallback(
    (draft: LocalDraft) => {
      hapticSelection();
      navigation.navigate("Compose", { draftId: draft.id });
    },
    [navigation],
  );

  const confirmRemove = useCallback(
    (draft: LocalDraft) => {
      hapticMedium();
      void confirm({
        title: "删除草稿",
        message: "删除后不可恢复。",
        confirmLabel: "删除",
        danger: true,
      }).then((ok) => {
        if (ok) void drafts.remove(draft.id);
      });
    },
    [drafts],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<LocalDraft>) => (
      <DraftCard draft={item} onOpen={() => openDraft(item)} onRemove={() => confirmRemove(item)} />
    ),
    [openDraft, confirmRemove],
  );

  if (!drafts.hydrated) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <LoadingState label="正在读取草稿" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.notice}>
        <AppIcon name="information-circle-outline" size={15} color={colors.brandInk} />
        <Text style={styles.noticeText}>
          草稿只保存在本机，换设备或重装 App 后不会自动恢复；图片草稿同样只保留文字。
        </Text>
      </View>

      <FlatList
        data={drafts.drafts}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
          paddingBottom: insets.bottom + spacing.xxl,
        }}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm + 2 }} />}
        ListEmptyComponent={
          <EmptyState
            icon="document-text-outline"
            title="暂无草稿"
            description="在发布器里写一半点「保存草稿」，就会出现在这里。"
            actionLabel="去写一条"
            onAction={() => navigation.navigate("Compose")}
          />
        }
      />
    </View>
  );
}

function DraftCard({
  draft,
  onOpen,
  onRemove,
}: {
  draft: LocalDraft;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const tone = contentKindTone(draft.kind);
  const time = new Date(draft.savedAt).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <Pressable
      onPress={onOpen}
      onLongPress={onRemove}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={draft.title || "打开草稿"}
    >
      <View style={styles.cardHead}>
        <View style={[styles.kindChip, { backgroundColor: tone.soft }]}>
          <Text style={[styles.kindText, { color: tone.ink }]}>{contentKindLabel(draft.kind)}</Text>
        </View>
        <Text style={styles.time}>{time}</Text>
        <Pressable
          onPress={onRemove}
          hitSlop={8}
          style={styles.delBtn}
          accessibilityRole="button"
          accessibilityLabel="删除草稿"
        >
          <AppIcon name="trash-outline" size={16} color={colors.textTertiary} />
        </Pressable>
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {draft.title || draft.body.slice(0, 24) || "未命名草稿"}
      </Text>
      {draft.body ? (
        <Text style={styles.body} numberOfLines={2}>
          {draft.body}
        </Text>
      ) : null}
      {draft.circleName ? (
        <Text style={styles.circleHint} numberOfLines={1}>发布到圈子：{draft.circleName}</Text>
      ) : null}
    </Pressable>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },

    notice: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: spacing.sm,
      marginHorizontal: spacing.lg,
      marginTop: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.md,
      backgroundColor: colors.brandSoft,
    },
    noticeText: { flex: 1, fontSize: fontSize.caption, lineHeight: lineHeight.footnote, color: colors.brandInk },

    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      ...elevation.cardSm,
    },
    cardPressed: { opacity: 0.9 },
    cardHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    kindChip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.sm },
    kindText: { fontSize: fontSize.badge, fontWeight: "700" },
    time: { flex: 1, fontSize: fontSize.caption, color: colors.textTertiary },
    delBtn: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.surfaceMuted,
      alignItems: "center",
      justifyContent: "center",
    },
    title: {
      marginTop: spacing.sm,
      fontSize: fontSize.body,
      lineHeight: lineHeight.body,
      fontWeight: "700",
      color: colors.text,
    },
    body: { marginTop: spacing.xs, fontSize: fontSize.footnote, lineHeight: lineHeight.footnote, color: colors.textSecondary },
    circleHint: { marginTop: spacing.xs, fontSize: fontSize.caption, color: colors.textTertiary },
  });
}
