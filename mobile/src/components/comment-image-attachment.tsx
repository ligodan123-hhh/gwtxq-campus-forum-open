import { Pressable, StyleSheet, Text, View } from "react-native";

import { AppIcon } from "@/components/AppIcon";
import { SmartImage } from "@/components/smart-image";
import { useColors } from "@/theme/ThemeContext";
import { fontSize, radius, spacing } from "@/theme/tokens";

export function CommentImageAttachment({ image, disabled, picking, onChoose, onCamera, onRemove, onPreview }: {
  image: { uri: string } | null;
  disabled: boolean;
  picking: boolean;
  onChoose: () => void;
  onCamera: () => void;
  onRemove: () => void;
  onPreview: (uri: string) => void;
}) {
  const colors = useColors();
  return <View style={styles.root}>
    {image ? <View style={styles.previewRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="预览待发送评论图片" onPress={() => onPreview(image.uri)} style={styles.preview}>
        <SmartImage uri={image.uri} style={styles.preview} contentFit="cover" />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="移除评论图片" onPress={onRemove} disabled={disabled} style={styles.action}>
        <AppIcon name="close-circle-outline" size={20} color={colors.textSecondary} />
        <Text style={{ color: colors.textSecondary, fontSize: fontSize.caption }}>移除图片</Text>
      </Pressable>
    </View> : null}
    <View style={styles.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel="选择评论图片" disabled={disabled || picking} onPress={onChoose} style={[styles.action, (disabled || picking) && styles.disabled]}>
        <AppIcon name="image-outline" size={20} color={colors.textSecondary} />
        <Text style={{ color: colors.textSecondary, fontSize: fontSize.caption }}>{picking ? "正在选图…" : image ? "更换图片" : "图片"}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="拍摄评论图片" disabled={disabled || picking} onPress={onCamera} style={[styles.action, (disabled || picking) && styles.disabled]}>
        <AppIcon name="camera-outline" size={20} color={colors.textSecondary} />
        <Text style={{ color: colors.textSecondary, fontSize: fontSize.caption }}>拍摄</Text>
      </Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  action: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm, flexDirection: "row", alignItems: "center", gap: spacing.xs },
  previewRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  preview: { width: 72, height: 72, borderRadius: radius.md, overflow: "hidden" },
  disabled: { opacity: 0.5 },
});
