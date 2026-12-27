import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { WorkflowActions } from "@/components/workflow-actions";
import { CommentImageAttachment } from "@/components/comment-image-attachment";
import { SmartImage } from "@/components/smart-image";
import { useRefreshPostWorkflows } from "@/hooks/workflows";
import type { ContentViewModel, PostCommentViewModel } from "@/api/types";
import { useAuth } from "@/auth/auth-context";
import { useCommentComposer } from "@/hooks/use-comment-composer";
import {
  useComments,
  useDeleteComment,
  usePost,
  useToggleLike,
  useToggleSave,
} from "@/hooks/queries";
import { confirm } from "@/components/feedback";
import { Avatar, Toast } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/states";
import { hapticLight, hapticSelection } from "@/lib/haptics";
import { formatRelativeTime } from "@/lib/format";
import { pickMediaUrl } from "@/lib/media";
import { nativeLostSide } from "@/lib/feature-filters";
import type { RootStackParamList } from "@/navigation/types";
import { fontSize, lineHeight, radius, spacing, touchTarget } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";

/* ============================================================================ */
/* Feature-circle detail (W3-B).                                                 */
/*                                                                              */
/* Structured variant of post detail: errand status flow + 我来帮, skill booking */
/* bottom sheet, lost claim / 联系失主, and a fully-anonymous treehole comment    */
/* thread. Anonymous protection is enforced here too — for treehole the author   */
/* block and every comment are renumbered 匿名用户 1..N regardless of what the  */
/* API returned.                                                                 */
/* ============================================================================ */

type Nav = NativeStackNavigationProp<RootStackParamList>;
type DetailRoute = RouteProp<RootStackParamList, "FeatureCircleDetail">;

const TONES: Record<string, { base: string; soft: string; ink: string }> = {
  errand: { base: "#E5585F", soft: "#FDECEC", ink: "#C23B42" },
  skills: { base: "#3B82F6", soft: "#EAF1FE", ink: "#1D5FD6" },
  lost: { base: "#22C55E", soft: "#E8F9EE", ink: "#15803D" },
  treehole: { base: "#6366F1", soft: "#EEF0FF", ink: "#4347C8" },
};

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function FeatureCircleDetailScreen({
  route,
  navigation,
}: {
  route: DetailRoute;
  navigation: Nav;
}) {
  const colors = useColors();
  const keyboardInset = useKeyboardInset();
  const styles = useStyles();

  const { postId, featureType, preview } = route.params;
  const refreshWorkflows = useRefreshPostWorkflows(postId);
  const tone = TONES[featureType] ?? { base: colors.brand, soft: colors.brandSoft, ink: colors.brandInk };
  const insets = useSafeAreaInsets();
  const isTreehole = featureType === "treehole";

  const postQuery = usePost(postId);
  const post: ContentViewModel | undefined = postQuery.data ?? preview;
  const commentsQuery = useComments(postId);
  const comments = (commentsQuery.data ?? []) as PostCommentViewModel[];
  const like = useToggleLike(postId);
  const save = useToggleSave(postId);
  const deleteComment = useDeleteComment(postId);
  const confirmDeleteComment = useCallback(
    (comment: PostCommentViewModel) => {
      void confirm({
        title: "删除评论",
        message: "删除后不可恢复，确定删除这条评论吗？",
        confirmLabel: "删除",
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        deleteComment.mutateAsync(comment.id).catch(() => undefined);
      });
    },
    [deleteComment],
  );

  const { session } = useAuth();
  const commentDisabledReason = session?.capabilities.canInteract !== true
    ? session ? "当前账号暂不能参与互动" : "登录后参与互动"
    : post?.commentPermission === "off" && !post.isOwn ? "作者已关闭这条内容的评论" : undefined;
  const composer = useCommentComposer(postId, Boolean(commentDisabledReason));
  const { draft, onDraftChange, submit: sendComment } = composer;
  const [toast, setToast] = useState<{ visible: boolean; tone: "success" | "error" | "info"; message: string }>({
    visible: false,
    tone: "info",
    message: "",
  });
  const showToast = useCallback((t: "success" | "error" | "info", m: string) => {
    setToast({ visible: true, tone: t, message: m });
  }, []);

  if (!post) {
    return (
      <View style={styles.root}>
        <DetailBand title="" onBack={() => navigation.goBack()} />
        {postQuery.isLoading ? (
          <LoadingState label="加载中…" />
        ) : (
          <ErrorState message="帖子不存在或已被删除" onRetry={() => void postQuery.refetch()} />
        )}
      </View>
    );
  }

  const fd = (post.featureData ?? {}) as Record<string, unknown>;
  const lostIsFound = nativeLostSide(post) === "found";

  /* ----------------------------------------------------------- comment ----- */
  const submitComment = async () => {
    try {
      if (await sendComment()) hapticLight();
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "回应失败，请稍后再试");
    }
  };

  /* ----------------------------------------------------------- render ------ */
  const errandInfo = {
    category: str(fd.category) ?? str(fd.helpType) ?? "互助",
    location: str(fd.location),
    deadline: str(fd.deadline) ?? str(fd.expectedTime),
    reward: str(fd.reward) ?? str(fd.rewardDescription),
    urgent: Boolean(str(fd.urgency)?.includes("急")),
  };
  const lostInfo = {
    side: lostIsFound ? "我捡到" : "我丢了",
    location: str(fd.location),
    time: str(fd.time) ?? str(fd.lostTime),
    pickup: str(fd.pickupSpot),
  };

  return (
    <View style={styles.root}>
      <DetailBand
        title={
          featureType === "errand" ? "互助任务"
            : featureType === "skills" ? "技能服务"
              : featureType === "lost" ? "失物招领"
                : "树洞"
        }
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        style={styles.bodyScroll}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 120 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={postQuery.isRefetching || commentsQuery.isRefetching} onRefresh={() => { void postQuery.refetch(); void commentsQuery.refetch(); void refreshWorkflows(); }} />}
      >
        {/* title */}
        <Text style={styles.title}>{post.title}</Text>

        {/* author / anonymous block */}
        {isTreehole ? (
          <View style={styles.anonRow}>
            <View style={[styles.anonDot, { backgroundColor: tone.soft }]}>
              <AppIcon name="eye-off-outline" size={14} color={tone.ink} />
            </View>
            <Text style={styles.anonText}>匿名发布 · {formatRelativeTime(post.createdAtIso)}</Text>
          </View>
        ) : (
          <View style={styles.authorRow}>
            <Avatar uri={post.author.avatarUrl} initials={post.author.initials} size={36} />
            <View style={{ flex: 1 }}>
              <View style={styles.authorNameRow}>
                <Text style={styles.authorName}>{post.author.name}</Text>
                {post.author.verified ? (
                  <AppIcon name="checkmark-circle" size={14} color="#3B82F6" />
                ) : null}
              </View>
              <Text style={styles.authorTime}>{formatRelativeTime(post.createdAtIso)}</Text>
            </View>
          </View>
        )}

        {/* body */}
        {post.body ? (
          <Text style={[styles.body, isTreehole && styles.thBodyText]}>{post.body}</Text>
        ) : null}

        {/* media */}
        {post.bodyMedia && post.bodyMedia.length > 0 ? (
          <View style={styles.mediaGrid}>
            {post.bodyMedia.map((m) => (
              <Image
                key={m.id}
                source={{ uri: pickMediaUrl(m) ?? undefined }}
                style={styles.mediaImg}
                contentFit="cover"
                transition={120}
              />
            ))}
          </View>
        ) : null}

        {/* errand structured info */}
        {featureType === "errand" ? (
          <View style={styles.infoCard}>
            <InfoRow label="类型" value={errandInfo.category} />
            {errandInfo.location ? <InfoRow label="地点" value={errandInfo.location} /> : null}
            {errandInfo.deadline ? <InfoRow label="期望时间" value={errandInfo.deadline} /> : null}
            {errandInfo.reward ? (
              <InfoRow label="报酬" value={errandInfo.reward} accent={tone} />
            ) : null}
            <InfoRow label="紧急度" value={errandInfo.urgent ? "紧急" : "普通"} />
          </View>
        ) : null}

        {/* skill structured info */}
        {featureType === "skills" ? (
          <View style={styles.infoCard}>
            <Text style={styles.infoCardTitle}>技能标签</Text>
            <View style={styles.tagWrap}>
              {(post.tags.length > 0 ? post.tags : ["一技之长"]).map((t) => (
                <View key={t} style={[styles.skillTag, { backgroundColor: tone.soft }]}>
                  <Text style={[styles.skillTagText, { color: tone.ink }]}>{t}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.skillPriceHint}>
              服务安排以双方沟通为准
            </Text>
          </View>
        ) : null}

        {/* lost structured info */}
        {featureType === "lost" ? (
          <View style={styles.infoCard}>
            <InfoRow label="类型" value={lostInfo.side} />
            {lostInfo.location ? <InfoRow label="地点" value={lostInfo.location} /> : null}
            {lostInfo.time ? <InfoRow label="时间" value={lostInfo.time} /> : null}
            {lostInfo.pickup ? <InfoRow label="拾取点" value={lostInfo.pickup} /> : null}
          </View>
        ) : null}

        <WorkflowActions post={post} />

        {/* like / save row */}
        <View style={styles.engageRow}>
          <Pressable
            onPress={() => like.mutate(!post.interaction.liked)}
            style={styles.engageBtn}
            accessibilityRole="button"
          >
            <AppIcon
              name={post.interaction.liked ? "heart" : "heart-outline"}
              size={18}
              color={post.interaction.liked ? colors.danger : colors.textSecondary}
            />
            <Text style={styles.engageText}>{post.interaction.likeCount}</Text>
          </Pressable>
          <Pressable
            onPress={() => save.mutate(!post.interaction.saved)}
            style={styles.engageBtn}
            accessibilityRole="button"
          >
            <AppIcon
              name={post.interaction.saved ? "bookmark" : "bookmark-outline"}
              size={18}
              color={post.interaction.saved ? colors.brandInk : colors.textSecondary}
            />
            <Text style={styles.engageText}>{post.interaction.saveCount}</Text>
          </Pressable>
        </View>

        {/* comments */}
        <Text style={styles.commentsTitle}>
          {isTreehole ? "温暖回应" : "评论"} · {comments.filter((entry) => !entry.deleted).length}
        </Text>
        {commentsQuery.isPending ? (
          <LoadingState label={commentsQuery.isPaused ? "评论读取暂时中断，恢复后会继续。" : "正在加载评论…"} />
        ) : commentsQuery.isError ? (
          <ErrorState message="评论加载失败" onRetry={() => void commentsQuery.refetch()} />
        ) : comments.length === 0 ? (
          <Text style={styles.noComments}>
            {isTreehole ? "还没有回应，写下第一句温暖的话吧。" : "还没有评论，来抢沙发。"}
          </Text>
        ) : (
          comments.map((c, i) => (
            <View key={c.id} style={styles.commentRow}>
              {isTreehole ? (
                <View style={[styles.anonDot, { backgroundColor: tone.soft, width: 32, height: 32, borderRadius: 16 }]}>
                  <Text style={[styles.anonInitial, { color: tone.ink }]}>{i + 1}</Text>
                </View>
              ) : (
                <Avatar uri={c.author.avatarUrl} initials={c.author.initials} size={32} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.commentAuthor}>
                  {isTreehole ? `匿名用户 ${i + 1}` : c.author.name}
                </Text>
                {c.body ? <Text style={styles.commentBody}>{c.body}</Text> : null}
                {!c.deleted && pickMediaUrl(c.media) ? <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="查看评论图片"
                  style={styles.commentImage}
                  onPress={() => navigation.navigate("ImageViewer", { urls: [pickMediaUrl(c.media)!], index: 0 })}
                >
                  <SmartImage uri={pickMediaUrl(c.media)!} style={styles.commentImage} contentFit="cover" />
                </Pressable> : null}
                <Text style={styles.commentTime}>{formatRelativeTime(c.createdAt)}</Text>
                {c.canDelete ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="删除这条评论"
                    hitSlop={6}
                    style={styles.commentDelete}
                    onPress={() => confirmDeleteComment(c)}
                  >
                    <Text style={styles.commentDeleteText}>删除</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* comment composer */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ paddingBottom: keyboardInset }}>
        <View style={styles.attachmentBar}>
          {composer.replyTo ? (
            <View style={styles.replyBar}>
              <Text style={styles.replyText} numberOfLines={1}>
                {isTreehole ? "回复匿名用户" : `回复 ${composer.replyTo.author.name}`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="取消回复"
                onPress={() => composer.onReplyChange(null)}
                style={styles.cancelReply}
              >
                <Text style={styles.cancelReplyText}>取消</Text>
              </Pressable>
            </View>
          ) : null}
          <CommentImageAttachment
            image={composer.image}
            disabled={Boolean(commentDisabledReason)}
            picking={composer.picking}
            onChoose={() => void composer.pickImage("library")}
            onCamera={() => void composer.pickImage("camera")}
            onRemove={composer.removeImage}
            onPreview={uri => navigation.navigate("ImageViewer", { urls: [uri], index: 0 })}
          />
          {composer.error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{composer.error}</Text> : null}
          {composer.needsDraftRecovery ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={composer.recoveringDraft ? "正在重试读取草稿" : "重试读取草稿"}
              accessibilityState={{ disabled: composer.recoveringDraft, busy: composer.recoveringDraft }}
              disabled={composer.recoveringDraft}
              onPress={() => void composer.retryDraftRecovery()}
              style={styles.draftRecoveryButton}
            >
              <Text style={styles.draftRecoveryText}>{composer.recoveringDraft ? "正在重试…" : "重试读取草稿"}</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
          <View style={styles.composerInput}>
            <TextInput
              value={draft}
              onChangeText={onDraftChange}
              editable={!commentDisabledReason}
              accessibilityLabel="评论输入框"
              placeholder={commentDisabledReason ?? (isTreehole ? "写下一句温暖的回应（匿名）" : "友善地说点什么…")}
              placeholderTextColor={colors.textTertiary}
              style={styles.composerInputText}
              multiline
              maxLength={500}
            />
          </View>
          <Pressable
            onPress={() => void submitComment()}
            disabled={(!draft.trim() && !composer.image) || composer.pending || Boolean(commentDisabledReason)}
            style={({ pressed }) => [
              styles.sendBtn,
              { backgroundColor: tone.base },
              ((!draft.trim() && !composer.image) || composer.pending || commentDisabledReason) && { opacity: 0.5 },
              pressed && { opacity: 0.85 },
            ]}
            accessibilityRole="button"
            accessibilityLabel="发送"
          >
            {composer.pending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <AppIcon name="send" size={18} color="#fff" />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* booking sheet (skill) */}
      <Toast
        visible={toast.visible}
        tone={toast.tone}
        message={toast.message}
        onDismiss={() => setToast((t) => ({ ...t, visible: false }))}
      />
    </View>
  );
}

/* ============================================================ sub pieces === */

function DetailBand({
  title,
  onBack,
}: {
  title: string;
  onBack: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.band, { backgroundColor: colors.surfaceMuted, paddingTop: insets.top + spacing.xs }]}>
      <Pressable
        onPress={onBack}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="返回"
        style={styles.backBtn}
      >
        <AppIcon name="chevron-back" size={22} color={colors.text} />
      </Pressable>
      <Text style={styles.bandTitle}>{title}</Text>
    </View>
  );
}

function InfoRow({ label, value, accent }: { label: string; value: string; accent?: { ink: string } }) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, accent ? { color: accent.ink, fontWeight: "700" } : null]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  bodyScroll: { flex: 1 },

  band: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  backBtn: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: touchTarget / 2,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  bandTitle: { fontSize: fontSize.title, fontWeight: "800", color: colors.text },

  title: { fontSize: fontSize.h2, lineHeight: 30, fontWeight: "900", color: colors.text, letterSpacing: -0.3 },
  authorRow: { marginTop: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.sm + 2 },
  authorNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  authorName: { fontSize: fontSize.body, fontWeight: "700", color: colors.text },
  authorTime: { fontSize: fontSize.caption, color: colors.textTertiary, marginTop: 1 },
  anonRow: { marginTop: spacing.md, flexDirection: "row", alignItems: "center", gap: 7 },
  anonDot: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  anonInitial: { fontSize: 12, fontWeight: "800" },
  anonText: { fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "600" },

  body: { marginTop: spacing.md, fontSize: fontSize.body, lineHeight: lineHeight.body + 4, color: colors.text },
  thBodyText: { lineHeight: 26 },
  mediaGrid: { marginTop: spacing.md, flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  mediaImg: { width: 110, height: 110, borderRadius: radius.md, backgroundColor: colors.skeleton },

  infoCard: {
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: spacing.md + 2,
  },
  infoCardTitle: { fontSize: fontSize.footnote, fontWeight: "800", color: colors.text, marginBottom: spacing.sm },
  infoRow: { flexDirection: "row", paddingVertical: spacing.xs, gap: spacing.md },
  infoLabel: { width: 64, fontSize: fontSize.footnote, color: colors.textTertiary },
  infoValue: { flex: 1, fontSize: fontSize.footnote, color: colors.text, fontWeight: "600" },
  tagWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: spacing.sm },
  skillTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  skillTagText: { fontSize: 11, fontWeight: "700" },
  skillPriceHint: { fontSize: fontSize.caption, color: colors.textTertiary, marginTop: spacing.xs },

  flowRow: { marginTop: spacing.md, flexDirection: "row", alignItems: "center" },
  flowStep: { flexDirection: "row", alignItems: "center", flex: 1 },
  flowDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  flowDotOn: { backgroundColor: "#16A34A" },
  flowLabel: { marginLeft: 5, fontSize: 11, color: colors.textTertiary, fontWeight: "600" },
  flowLabelOn: { color: "#16A34A" },
  flowLine: { flex: 1, height: 2, backgroundColor: colors.surfaceMuted, marginHorizontal: 6 },
  flowLineOn: { backgroundColor: "#16A34A" },

  actionRow: { marginTop: spacing.md, flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  primaryBtn: { flex: 1, height: 46, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  primaryBtnText: { color: "#fff", fontSize: fontSize.body, fontWeight: "700" },
  secondaryBtn: {
    height: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { fontSize: fontSize.body, fontWeight: "700", color: colors.textSecondary },
  doneTag: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: spacing.sm },
  doneText: { color: "#16A34A", fontWeight: "800", fontSize: fontSize.body },

  engageRow: { marginTop: spacing.md, flexDirection: "row", gap: spacing.lg },
  engageBtn: { flexDirection: "row", alignItems: "center", gap: 5 },
  engageText: { fontSize: fontSize.footnote, color: colors.textSecondary, fontWeight: "600" },

  commentsTitle: { marginTop: spacing.lg, fontSize: fontSize.body, fontWeight: "800", color: colors.text },
  noComments: { marginTop: spacing.sm, fontSize: fontSize.footnote, color: colors.textTertiary },
  commentRow: { marginTop: spacing.md, flexDirection: "row", gap: spacing.sm + 2 },
  commentAuthor: { fontSize: fontSize.caption, fontWeight: "700", color: colors.text },
  commentBody: { marginTop: 2, fontSize: fontSize.footnote, lineHeight: 20, color: colors.text },
  commentTime: { marginTop: 2, fontSize: 11, color: colors.textTertiary },
  commentDelete: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: spacing.sm },
  commentDeleteText: { fontSize: fontSize.caption, fontWeight: "600", color: colors.danger },
  commentImage: { width: 160, maxWidth: "100%", height: 120, borderRadius: radius.md, marginTop: spacing.xs, overflow: "hidden" },
  draftRecoveryButton: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: spacing.sm },
  draftRecoveryText: { color: colors.brandInk, fontSize: fontSize.footnote, fontWeight: "700" },
  attachmentBar: { paddingHorizontal: spacing.lg, backgroundColor: colors.surface },
  replyBar: { flexDirection: "row", alignItems: "center" },
  replyText: { flex: 1, color: colors.textSecondary, fontSize: fontSize.footnote },
  cancelReply: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  cancelReplyText: { color: colors.textSecondary, fontSize: fontSize.footnote },

  composerBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  composerInput: {
    flex: 1,
    maxHeight: 100,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  composerInputText: { fontSize: fontSize.body, color: colors.text, padding: 0 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },

  sheetBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  sheetGrabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#D5DBDD", marginBottom: spacing.sm },
  sheetTitle: { fontSize: fontSize.title, fontWeight: "800", color: colors.text },
  sheetLabel: { marginTop: spacing.md, fontSize: fontSize.footnote, color: colors.textSecondary, fontWeight: "700" },
  sheetChips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm },
  sheetChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: "transparent",
  },
  sheetChipText: { fontSize: fontSize.footnote, color: colors.textSecondary },
  sheetInput: {
    marginTop: spacing.sm,
    minHeight: 64,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: fontSize.footnote,
    color: colors.text,
    textAlignVertical: "top",
  },
  sheetSubmit: { marginTop: spacing.md, height: 46, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  sheetSubmitText: { color: "#fff", fontSize: fontSize.body, fontWeight: "700" },
  });
}
