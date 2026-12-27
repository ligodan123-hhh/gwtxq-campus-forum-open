import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { NotificationViewModel } from "@/api/types";
import { Avatar } from "@/components/ui";
import { formatRelativeTime } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import { contentKinds } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import { fontSize, radius, spacing } from "@/theme/tokens";

/**
 * Semantic notification row (2.0).
 *
 * The three categories MUST look visibly different:
 *  - interaction (like / comment / follow): real user avatar + actor name +
 *    verb sentence + optional post preview thumbnail.
 *  - system: teal icon tile + "系统通知" chip + green dot + badge CTA.
 *  - announcement: indigo treehole-tint card + "公告" chip + "去看看" link.
 *
 * Unread rows (readAt === null) carry a subtle brand wash so the eye skims
 * straight to what is new.
 */
export function NotificationRow({
  item,
  onPress,
}: {
  item: NotificationViewModel;
  onPress: () => void;
}) {
  const category = item.category;
  if (category === "system") return <SystemNotification item={item} onPress={onPress} />;
  if (category === "announcements") return <AnnouncementNotification item={item} onPress={onPress} />;
  return <InteractionNotification item={item} onPress={onPress} />;
}

function InteractionNotification({
  item,
  onPress,
}: {
  item: NotificationViewModel;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const actor = item.actor;
  const avatarUri = resolveMediaUrl(actor?.avatarUrl ?? null);
  const unread = !item.readAt;
  // The server's `body` already reads like "赞了你的帖子" / "评论了你的帖子…";
  // compose it with the actor name to mirror the design sentence.
  const name = actor?.name ?? item.title;
  const previewThumb = pickPreviewThumb(item);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.interactionCard,
        unread && styles.interactionUnread,
        pressed && styles.cardPressed,
      ]}
      accessibilityRole="button"
    >
      <Avatar
        uri={avatarUri}
        initials={(actor?.name ?? "?").slice(0, 1)}
        size={44}
      />
      <View style={styles.body}>
        <Text style={styles.interactionLine} numberOfLines={2}>
          <Text style={styles.actorName}>{name}</Text>
          {item.body ? `  ${item.body}` : ""}
        </Text>
        {item.target?.label ? (
          <View style={styles.previewChip}>
            <Text style={styles.previewChipText} numberOfLines={1}>
              {item.target.label}
            </Text>
          </View>
        ) : null}
        <Text style={styles.time}>{formatRelativeTime(item.createdAt)}</Text>
      </View>
      {previewThumb ? (
        <Image source={{ uri: previewThumb }} style={styles.thumb} contentFit="cover" transition={120} />
      ) : null}
    </Pressable>
  );
}

function SystemNotification({
  item,
  onPress,
}: {
  item: NotificationViewModel;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const unread = !item.readAt;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.systemCard,
        unread && styles.systemCardUnread,
        pressed && styles.cardPressed,
      ]}
      accessibilityRole="button"
    >
      <View style={styles.systemTile}>
        <AppIcon name="notifications" size={22} color={colors.textInverse} />
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {item.title}
          </Text>
          <View style={styles.sysChip}>
            <Text style={styles.sysChipText}>系统通知</Text>
          </View>
          {!item.readAt ? <View style={styles.greenDot} /> : null}
        </View>
        {item.body ? (
          <Text style={styles.bodyText} numberOfLines={2}>
            {item.body}
          </Text>
        ) : null}
        {item.target?.label ? (
          <Text style={styles.cta}>{item.target.label} →</Text>
        ) : null}
        <Text style={styles.time}>{formatRelativeTime(item.createdAt)}</Text>
      </View>
    </Pressable>
  );
}

function AnnouncementNotification({
  item,
  onPress,
}: {
  item: NotificationViewModel;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const unread = !item.readAt;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.announceCard,
        unread && styles.announceCardUnread,
        pressed && styles.cardPressed,
      ]}
      accessibilityRole="button"
    >
      <View style={styles.announceTile}>
        <AppIcon name="megaphone" size={20} color={colors.textInverse} />
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {item.title}
          </Text>
          <View style={styles.annChip}>
            <Text style={styles.annChipText}>公告</Text>
          </View>
        </View>
        {item.body ? (
          <Text style={styles.bodyText} numberOfLines={2}>
            {item.body}
          </Text>
        ) : null}
        <Text style={styles.cta}>去看看 →</Text>
        <Text style={styles.time}>{formatRelativeTime(item.createdAt)}</Text>
      </View>
    </Pressable>
  );
}

/** Interaction notifications may carry a post thumbnail via `interaction` metadata. */
function pickPreviewThumb(item: NotificationViewModel): string | null {
  const interaction = item.interaction as
    | { mediaUrl?: string; thumbnailUrl?: string }
    | null
    | undefined;
  const raw = interaction?.thumbnailUrl ?? interaction?.mediaUrl ?? null;
  return raw ? resolveMediaUrl(raw) : null;
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  cardPressed: { opacity: 0.9 },

  /* interaction */
  interactionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSoft,
  },
  interactionUnread: { backgroundColor: "#F4FAF8" },
  body: { flex: 1, minWidth: 0 },
  interactionLine: { fontSize: fontSize.footnote, lineHeight: 19, color: colors.text },
  actorName: { fontWeight: "700", color: colors.text },
  previewChip: {
    marginTop: spacing.xs,
    alignSelf: "flex-start",
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    maxWidth: "100%",
  },
  previewChipText: { fontSize: fontSize.caption, color: colors.textSecondary },
  thumb: { width: 44, height: 44, borderRadius: radius.sm },
  time: { marginTop: 5, fontSize: fontSize.caption, color: colors.textTertiary },

  /* system */
  systemCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.brandSoft,
    borderRadius: radius.lg,
  },
  systemCardUnread: { backgroundColor: "#DFF0EC" },
  systemTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, flexWrap: "wrap" },
  title: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.text },
  sysChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  sysChipText: { fontSize: 10, fontWeight: "700", color: colors.textInverse },
  greenDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  bodyText: { marginTop: 3, fontSize: fontSize.caption, lineHeight: 17, color: colors.textSecondary },
  cta: { marginTop: 6, fontSize: fontSize.footnote, color: colors.brandInk, fontWeight: "600" },

  /* announcement */
  announceCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: contentKinds.treehole.soft,
    borderRadius: radius.lg,
  },
  announceCardUnread: { backgroundColor: "#E0E0FA" },
  announceTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: contentKinds.treehole.base,
    alignItems: "center",
    justifyContent: "center",
  },
  annChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: contentKinds.treehole.base,
  },
  annChipText: { fontSize: 10, fontWeight: "700", color: colors.textInverse },
  });
}
