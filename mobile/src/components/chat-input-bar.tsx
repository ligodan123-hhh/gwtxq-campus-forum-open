import { AppIcon } from "@/components/AppIcon";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Toast } from "@/components/ui";
import {
  EMOJI_GROUPS,
  RECENT_EMOJI_KEY,
  STICKER_FAVORITES_KEY,
  pushRecent,
  type StickerFavorite,
} from "@/lib/chat-emoji";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

export type PickedImage = {
  uri: string;
  width?: number;
  height?: number;
};

const MAX_CHAT_IMAGE_BYTES = 8 * 1024 * 1024;

/** 聊天只收静态照片：动图给出明确提示而不是发出去再失败；超大图先拦下。 */
function guardChatImage(asset: { uri: string; fileSize?: number; mimeType?: string }): string | null {
  const mime = asset.mimeType ?? "";
  if (mime === "image/gif" || /\.gif(\?|$)/i.test(asset.uri)) {
    return "聊天仅支持静态照片，动图请改发静态图片（JPG/PNG）。";
  }
  if (mime && !["image/jpeg", "image/png", "image/webp"].includes(mime)) {
    return "聊天仅支持静态照片（JPG/PNG/WebP）。";
  }
  if (asset.fileSize !== undefined && asset.fileSize > MAX_CHAT_IMAGE_BYTES) {
    return "图片超过 8MB，请选择更小的照片后再发送。";
  }
  return null;
}

/**
 * Text, photo library and camera entry points share one pending selection.
 * The parent owns upload and send; canceled/denied selection sends nothing.
 */
export function ChatInputBar({
  draft,
  onChangeDraft,
  onSendText,
  onSendImage,
  onSendSticker,
  sending,
}: {
  draft: string;
  onChangeDraft: (text: string) => void;
  onSendText: () => void;
  /** Parent owns upload+send; the bar only picks the asset. */
  onSendImage: (asset: PickedImage) => void | Promise<void>;
  /** 收藏表情已上传过，直接复用 mediaId 发送。 */
  onSendSticker: (favorite: StickerFavorite) => void | Promise<void>;
  sending: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();

  const [picking, setPicking] = useState(false);
  const pickerLock = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiTab, setEmojiTab] = useState<"emoji" | "fav">("emoji");
  const [recent, setRecent] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<StickerFavorite[]>([]);

  useEffect(() => {
    if (!emojiOpen) return;
    let cancelled = false;
    void (async () => {
      try {
        const [recentRaw, favRaw] = await Promise.all([
          AsyncStorage.getItem(RECENT_EMOJI_KEY),
          AsyncStorage.getItem(STICKER_FAVORITES_KEY),
        ]);
        if (cancelled) return;
        setRecent(recentRaw ? (JSON.parse(recentRaw) as string[]) : []);
        setFavorites(favRaw ? (JSON.parse(favRaw) as StickerFavorite[]) : []);
      } catch {
        // 读取失败时面板仍可用，只是没有最近/收藏
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [emojiOpen]);

  const insertEmoji = useCallback(
    (emoji: string) => {
      onChangeDraft(draft + emoji);
      setRecent((current) => {
        const next = pushRecent(current, emoji);
        void AsyncStorage.setItem(RECENT_EMOJI_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [draft, onChangeDraft],
  );

  const pickImage = useCallback(async () => {
    if (sending || pickerLock.current) return;
    pickerLock.current = true; setPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.8,
        allowsEditing: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      const guard = guardChatImage(asset);
      if (guard) { setToast(guard); return; }
      await onSendImage({ uri: asset.uri, width: asset.width, height: asset.height });
    } catch {
      setToast("无法打开相册");
    } finally { pickerLock.current = false; setPicking(false); }
  }, [onSendImage, sending]);

  const takePhoto = useCallback(async () => {
    if (sending || pickerLock.current) return;
    pickerLock.current = true; setPicking(true);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) { setToast("相机权限未开启，请允许使用相机后重试。"); return; }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      const guard = guardChatImage(asset);
      if (guard) { setToast(guard); return; }
      await onSendImage({ uri: asset.uri, width: asset.width, height: asset.height });
    } catch {
      setToast("无法打开相机");
    } finally { pickerLock.current = false; setPicking(false); }
  }, [onSendImage, sending]);

  const canSend = draft.trim().length > 0;

  return (
    <View style={styles.root}>
      {emojiOpen ? (
        <View style={styles.emojiPanel}>
          <View style={styles.emojiTabs}>
            <Pressable
              onPress={() => setEmojiTab("emoji")}
              style={[styles.emojiTab, emojiTab === "emoji" && styles.emojiTabActive]}
              accessibilityRole="button"
              accessibilityLabel="表情"
            >
              <Text style={[styles.emojiTabText, emojiTab === "emoji" && styles.emojiTabTextActive]}>表情</Text>
            </Pressable>
            <Pressable
              onPress={() => setEmojiTab("fav")}
              style={[styles.emojiTab, emojiTab === "fav" && styles.emojiTabActive]}
              accessibilityRole="button"
              accessibilityLabel="收藏表情"
            >
              <Text style={[styles.emojiTabText, emojiTab === "fav" && styles.emojiTabTextActive]}>收藏</Text>
            </Pressable>
            <Pressable
              onPress={() => setEmojiOpen(false)}
              style={styles.emojiTab}
              accessibilityRole="button"
              accessibilityLabel="收起表情面板"
            >
              <Text style={styles.emojiTabText}>收起</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.emojiScroll} keyboardShouldPersistTaps="handled">
            {emojiTab === "emoji" ? (
              <View>
                {recent.length ? (
                  <View style={styles.emojiGroup}>
                    <Text style={styles.emojiGroupTitle}>最近使用</Text>
                    <View style={styles.emojiGrid}>
                      {recent.map((emoji) => (
                        <Pressable
                          key={`recent-${emoji}`}
                          onPress={() => insertEmoji(emoji)}
                          style={styles.emojiCell}
                          accessibilityRole="button"
                          accessibilityLabel={`插入表情 ${emoji}`}
                        >
                          <Text style={styles.emojiGlyph}>{emoji}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}
                {EMOJI_GROUPS.map((group) => (
                  <View key={group.name} style={styles.emojiGroup}>
                    <Text style={styles.emojiGroupTitle}>{group.name}</Text>
                    <View style={styles.emojiGrid}>
                      {group.emojis.map((emoji) => (
                        <Pressable
                          key={`${group.name}-${emoji}`}
                          onPress={() => insertEmoji(emoji)}
                          style={styles.emojiCell}
                          accessibilityRole="button"
                          accessibilityLabel={`插入表情 ${emoji}`}
                        >
                          <Text style={styles.emojiGlyph}>{emoji}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            ) : favorites.length ? (
              <View style={styles.favGrid}>
                {favorites.map((favorite) => (
                  <Pressable
                    key={favorite.mediaId}
                    onPress={() => {
                      setEmojiOpen(false);
                      void onSendSticker(favorite);
                    }}
                    style={styles.favCell}
                    accessibilityRole="button"
                    accessibilityLabel="发送收藏表情"
                  >
                    <Image source={{ uri: favorite.url }} style={styles.favImage} resizeMode="cover" />
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={styles.favEmpty}>还没有收藏表情。长按图片消息选择「添加到表情」。</Text>
            )}
          </ScrollView>
        </View>
      ) : null}
      <View style={styles.row}>
        <TextInput
          testID="message.composer"
          accessibilityLabel="消息内容"
          value={draft}
          onChangeText={onChangeDraft}
          placeholder="发消息…"
          placeholderTextColor={colors.textTertiary}
          style={styles.input}
          multiline
          maxLength={5000}
          onFocus={() => setEmojiOpen(false)}
        />
        <IconCircle
          name="happy-outline"
          label="表情面板"
          onPress={() => {
            // 面板与软键盘互斥（抖音式）：开面板收键盘，点输入框收面板。
            if (!emojiOpen) Keyboard.dismiss();
            setEmojiOpen(!emojiOpen);
          }}
        />
        <IconCircle
          name="image-outline"
          label="图片"
          disabled={picking || sending}
          onPress={pickImage}
        />
        <IconCircle
          name="camera-outline"
          label="拍摄"
          disabled={picking || sending}
          onPress={takePhoto}
        />
        <Pressable
          onPress={onSendText}
          disabled={!canSend || sending || picking}
          style={({ pressed }) => [
            styles.send,
            (!canSend || sending || picking) && styles.sendDisabled,
            pressed && canSend && styles.sendPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="发送"
          accessibilityState={{ disabled: !canSend || sending || picking }}
        >
          {sending ? (
            <ActivityIndicator size="small" color={colors.textInverse} />
          ) : (
            <AppIcon name="arrow-up" size={18} color={colors.textInverse} />
          )}
        </Pressable>
      </View>

      <Toast
        visible={Boolean(toast)}
        message={toast ?? ""}
        onDismiss={() => setToast(null)}
      />
    </View>
  );
}

function IconCircle({
  name,
  label,
  onPress,
  disabled,
}: {
  name: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled }}
      hitSlop={6}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed, disabled && { opacity: 0.5 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <AppIcon name={name} size={24} color={colors.textSecondary} />
    </Pressable>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  root: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnPressed: { backgroundColor: colors.surfaceMuted },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: radius.lg,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.md,
    paddingTop: Platform.OS === "ios" ? spacing.sm : spacing.sm - 2,
    paddingBottom: Platform.OS === "ios" ? spacing.sm : spacing.sm - 2,
    fontSize: fontSize.body,
    color: colors.text,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  sendPressed: { backgroundColor: colors.brandPressed },
  sendDisabled: { backgroundColor: colors.borderStrong },
  emojiPanel: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: spacing.sm,
  },
  emojiTabs: { flexDirection: "row", gap: spacing.xs, marginBottom: spacing.xs },
  emojiTab: {
    paddingHorizontal: spacing.sm,
    minHeight: 32,
    justifyContent: "center",
    borderRadius: radius.md,
  },
  emojiTabActive: { backgroundColor: colors.brandSoft },
  emojiTabText: { fontSize: fontSize.caption, color: colors.textSecondary },
  emojiTabTextActive: { color: colors.brandInk, fontWeight: "600" },
  emojiScroll: { maxHeight: 240 },
  emojiGroup: { marginBottom: spacing.sm },
  emojiGroupTitle: {
    fontSize: fontSize.caption,
    color: colors.textTertiary,
    marginBottom: spacing.xs,
  },
  emojiGrid: { flexDirection: "row", flexWrap: "wrap" },
  emojiCell: {
    width: "12.5%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emojiGlyph: { fontSize: 24 },
  favGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  favCell: {
    width: "22%",
    aspectRatio: 1,
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  favImage: { width: "100%", height: "100%" },
  favEmpty: {
    fontSize: fontSize.caption,
    color: colors.textTertiary,
    textAlign: "center",
    paddingVertical: spacing.lg,
  },
  });
}
