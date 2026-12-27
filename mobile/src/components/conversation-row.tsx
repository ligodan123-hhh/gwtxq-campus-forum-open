import { AppIcon } from "@/components/AppIcon";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { ConversationViewModel } from "@/api/types";
import { Avatar, type IconName } from "@/components/ui";
import { formatConversationTime } from "@/lib/chat-time";
import { resolveMediaUrl } from "@/lib/media";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * One row in the chat list (2.0).
 *
 * Layout follows the WeChat-style design:
 *   avatar | name + verified + pin + mute + time
 *           | preview + unread count            | ···
 *
 * Unread conversations get a bold name; pinned / muted rows show small icons.
 * Group (circle) conversations use a rounded-square avatar tile.
 */
export function ConversationRow({
  conversation,
  onPress,
  onMore,
  moreDisabled = false,
}: {
  conversation: ConversationViewModel;
  onPress: () => void;
  onMore: () => void;
  moreDisabled?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();

  const isGroup = conversation.type === "group";
  const avatarUri = resolveMediaUrl(conversation.avatarUrl);
  const latest = conversation.latestMessage;
  const preview = latest
    ? latest.body || (latest.kind === "image" ? "[图片]" : "收到一条消息")
    : "开始聊天吧";
  const unread = conversation.unread > 0;
  const time = conversation.latestMessage
    ? formatConversationTime(conversation.latestMessage.createdAt)
    : "";

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
    >
      <Avatar
        uri={avatarUri}
        initials={conversation.initials.slice(0, 2)}
        size={48}
      />
      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text
            style={[styles.name, unread && styles.nameUnread]}
            numberOfLines={1}
          >
            {conversation.title}
          </Text>
          {conversation.pinned ? (
            <AppIcon name="pin" size={12} color={colors.textTertiary} />
          ) : null}
          {conversation.muted ? (
            <AppIcon name="notifications-off" size={12} color={colors.textTertiary} />
          ) : null}
          {time ? <Text style={styles.time}>{time}</Text> : <View style={{ flex: 1 }} />}
        </View>
        <View style={styles.bottomRow}>
          <Text style={styles.preview} numberOfLines={1}>
            {preview}
          </Text>
          {unread ? (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadText}>
                {conversation.unread > 99 ? "99+" : conversation.unread}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      <Pressable
        onPress={onMore}
        disabled={moreDisabled}
        accessibilityState={{ disabled: moreDisabled }}
        hitSlop={8}
        style={[styles.moreBtn, moreDisabled && { opacity: 0.4 }]}
        accessibilityRole="button"
        accessibilityLabel="会话更多操作"
      >
        <AppIcon name="ellipsis-horizontal" size={18} color={colors.textTertiary} />
      </Pressable>
    </Pressable>
  );
}

/**
 * A group (circle) conversation uses a 2×2-composite-style square avatar. The
 * backend returns a single avatar URL; when it is missing we fall back to a
 * rounded-square initial tile so groups read differently from DMs at a glance.
 */
export function GroupAvatarFallback({ initials }: { initials: string }) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.groupAvatar}>
      <Text style={styles.groupAvatarText}>{initials.slice(0, 2)}</Text>
    </View>
  );
}

export type { IconName };

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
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
  content: { flex: 1, minWidth: 0 },
  topRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  name: {
    flexShrink: 1,
    fontSize: fontSize.body,
    fontWeight: "500",
    color: colors.text,
  },
  nameUnread: { fontWeight: "700" },
  time: { marginLeft: "auto", fontSize: fontSize.caption, color: colors.textTertiary },
  bottomRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 3 },
  preview: {
    flex: 1,
    fontSize: fontSize.footnote,
    color: colors.textTertiary,
  },
  unreadBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadText: { color: colors.textInverse, fontSize: fontSize.badge, fontWeight: "700" },
  moreBtn: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  groupAvatar: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  groupAvatarText: { fontSize: 16, fontWeight: "700", color: colors.brandInk },
  });
}
