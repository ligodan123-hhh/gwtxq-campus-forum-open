import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  ActivityIndicator,
  FlatList,
  Share,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { ContentViewModel, PostCommentViewModel } from "@/api/types";
import { useAuth } from "@/auth/auth-context";
import { confirm } from "@/components/feedback";
import { ErrorState, EmptyState, LoadingState } from "@/components/states";
import { Avatar, Badge, MetaLine, SectionLabel, Tag, type IconName } from "@/components/ui";
import { ActionSheet, type ActionSheetItem } from "@/components/action-sheet";
import { IdentityNameplate } from "@/components/identity-nameplate";
import { SmartImage } from "@/components/smart-image";
import { CommentImageAttachment } from "@/components/comment-image-attachment";
import { useBlockProfile, useComments, useDeleteComment, useDeletePost, useFollowProfile, usePost, useToggleLike, useToggleSave } from "@/hooks/queries";
import { useCommentComposer } from "@/hooks/use-comment-composer";
import { WorkflowActions } from "@/components/workflow-actions";
import { useRefreshPostWorkflows } from "@/hooks/workflows";
import { describeFeaturePost } from "../../../lib/feature-circle-presentation";
import { hapticSelection } from "@/lib/haptics";
import { formatRelativeTime } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import { LETTER_SURFACE } from "@/lib/content-letter";
import { kindMeta, resolveAccent, useContentKindTone } from "@/theme/accent";
import { accents, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;
type DetailRoute = RouteProp<RootStackParamList, "PostDetail">;

/**
 * Post detail with comments.
 *
 * Deliberately *not* an enlarged feed card: the article block carries its own
 * typographic hierarchy (kind chip → title → author → body → tags), and the
 * comment thread plus the pinned composer are separate surfaces below it. The
 * native stack header stays visible so the platform back gesture keeps working.
 */
export function PostDetailScreen() {
  const colors = useColors();
  const keyboardInset = useKeyboardInset();
  const styles = useStyles();

  const { params } = useRoute<DetailRoute>();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const commentInputRef = useRef<TextInput>(null);
  const postId = params.postId;
  const refreshWorkflows = useRefreshPostWorkflows(postId);

  const detail = usePost(postId);
  const comments = useComments(postId);
  const post = detail.data ?? params.preview;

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

  const follow = useFollowProfile(post?.author.id ?? "");
  const [followOverride, setFollowOverride] = useState<boolean | null>(null);
  const following = followOverride ?? post?.author.following ?? false;

  const toggleFollow = useCallback(async () => {
    const next = !following;
    setFollowOverride(next);
    try {
      await follow.mutateAsync(next ? "follow" : "unfollow");
    } catch {
      setFollowOverride(!next);
    }
  }, [following, follow]);

  const sharePost = useCallback(() => {
    if (!post) return;
    void Share.share({
      message: `${post.title}\n${post.detailHref}`,
      url: post.detailHref,
    }).catch(() => undefined);
  }, [post]);

  const blockAuthor = useBlockProfile(post?.author.id ?? "");
  const deletePost = useDeletePost();
  const [sheetOpen, setSheetOpen] = useState(false);

  const canInteract = session?.capabilities.canInteract === true;
  const commentsClosed = post?.commentPermission === "off" && !post.isOwn;
  const commentDisabledReason = !canInteract
    ? session ? "当前账号暂不能参与互动" : "登录后参与互动"
    : commentsClosed ? "作者已关闭这条内容的评论" : undefined;
  const composer = useCommentComposer(postId, Boolean(commentDisabledReason));
  const { draft, replyTo, onDraftChange, onReplyChange, submit: submitComment } = composer;

  /** Flattens the reply tree into render rows while keeping depth for indent. */
  const rows = useMemo(() => flattenComments((comments.data ?? []).filter((entry) => !entry.deleted)), [comments.data]);

  const handleSubmit = useCallback(async () => {
    try {
      await submitComment();
    } catch {
      // The mutation exposes the service error below; retain the draft for retry.
    }
  }, [submitComment]);

  const beginReply = useCallback((entry: PostCommentViewModel) => {
    if (commentDisabledReason) return;
    onReplyChange(entry);
    commentInputRef.current?.focus();
  }, [commentDisabledReason, onReplyChange]);

  const openImage = useCallback(
    (urls: string[], index: number) => navigation.navigate("ImageViewer", { urls, index }),
    [navigation],
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={() => setSheetOpen(true)}
          hitSlop={8}
          style={styles.headerMore}
          accessibilityRole="button"
          accessibilityLabel="更多操作"
        >
          <AppIcon name="ellipsis-horizontal" size={20} color={colors.text} />
        </Pressable>
      ),
    });
  }, [navigation]);

  if (!post && detail.isLoading) {
    return <LoadingState label="正在加载帖子…" />;
  }
  if (!post) {
    return (
      <ErrorState
        message={(detail.error as Error | null)?.message}
        onRetry={() => void detail.refetch()}
      />
    );
  }

  const images: ArticleImage[] = [];
  for (const item of post.bodyMedia ?? post.media ?? []) {
    const url = resolveMediaUrl(item.publicUrl);
    if (!url) continue;
    images.push({
      url,
      width: item.width ?? undefined,
      height: item.height ?? undefined,
    });
  }

  const meta = kindMeta(post.kind);

  const isOwnDetail = Boolean(post.isOwn);
  const confirmBlockDetail = () =>
    void confirm({
      title: "屏蔽作者",
      message: `屏蔽后将不再展示「${post.author.name}」的内容，也不能继续私信，可在设置中解除。`,
      confirmLabel: "屏蔽",
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      blockAuthor
        .mutateAsync("block")
        .then(() => navigation.goBack())
        .catch(() => undefined);
    });
  const confirmDeleteDetail = () =>
    void confirm({
      title: "删除内容",
      message: "确定删除这条发布吗？此操作不可撤销。",
      confirmLabel: "删除",
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      deletePost
        .mutateAsync(post.contentId)
        .then(() => navigation.goBack())
        .catch(() => undefined);
    });
  const detailSheetItems: ActionSheetItem[] = isOwnDetail
    ? [
        { key: "share", label: "分享", icon: "share-social-outline", onSelect: sharePost },
        {
          key: "delete",
          label: "删除",
          description: "删除后不可恢复",
          icon: "trash-outline",
          danger: true,
          onSelect: confirmDeleteDetail,
        },
      ]
    : [
        { key: "share", label: "分享", icon: "share-social-outline", onSelect: sharePost },
        {
          key: "report",
          label: "举报",
          description: "选择原因并提交审核",
          icon: "flag-outline",
          danger: true,
          onSelect: () =>
            navigation.navigate("Report", {
              targetType: "post",
              targetId: postId,
              title: post.title,
            }),
        },
        {
          key: "block",
          label: "屏蔽作者",
          description: "不再看到对方内容并停止私信",
          icon: "ban-outline",
          danger: true,
          onSelect: confirmBlockDetail,
        },
      ];
  const accent = resolveAccent(post.visualTone ?? post.origin?.tone);
  // 只在「来自某个圈子 / 功能频道」时显示来源标签；大厅帖的来源是站点名，
  // 和作者行重复，反而把标题挤下去。
  const originKind = post.origin?.kind;
  const originName =
    originKind === "circle" || originKind === "feature" || originKind === "anonymous"
      ? (post.origin?.name ?? post.source?.name)
      : undefined;

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { paddingBottom: keyboardInset }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <FlatList
        data={rows}
        keyExtractor={(item) => item.comment.id}
        renderItem={({ item }: ListRenderItemInfo<CommentRow>) => (
          <CommentRowView row={item} onReply={beginReply} onOpenImage={openImage} onDelete={confirmDeleteComment} replyDisabled={Boolean(commentDisabledReason)} />
        )}
        ListHeaderComponent={
          <ArticleHeader
            post={post}
            images={images}
            kindLabel={meta.label}
            accent={accent}
            originName={originName}
            likeCount={post.interaction.likeCount}
            commentCount={comments.data ? rows.length : post.interaction.commentCount}
            following={following}
            isOwn={Boolean(post.isOwn)}
            onToggleFollow={toggleFollow}
            onOpenImage={openImage}
            onOpenAuthor={() => navigation.navigate("Profile", { userId: post.author.id })}
            commentsLoading={comments.isPending}
            commentsPaused={comments.isPaused}
            commentsError={comments.isError}
            onRetryComments={() => void comments.refetch()}
          />
        }
        ListEmptyComponent={
          comments.isPending || comments.isError ? null : (
            <EmptyState
              icon="chatbubbles-outline"
              title="还没有评论"
              description="来说点什么，让这条内容热闹起来。"
            />
          )
        }
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        refreshControl={
          <RefreshControl
            refreshing={detail.isRefetching || comments.isRefetching}
            onRefresh={() => {
              void detail.refetch();
              void comments.refetch();
              void refreshWorkflows();
            }}
            tintColor={colors.brand}
          />
        }
      />

      <CommentComposer
        inputRef={commentInputRef}
        draft={draft}
        onDraftChange={onDraftChange}
        onSubmit={handleSubmit}
        replyToName={replyTo?.author.name ?? null}
        onCancelReply={() => onReplyChange(null)}
        pending={composer.pending}
        error={composer.error ?? undefined}
        needsDraftRecovery={composer.needsDraftRecovery}
        recoveringDraft={composer.recoveringDraft}
        onRetryDraftRecovery={() => void composer.retryDraftRecovery()}
        hasImage={Boolean(composer.image)}
        attachment={<CommentImageAttachment
          image={composer.image}
          disabled={Boolean(commentDisabledReason)}
          picking={composer.picking}
          onChoose={() => void composer.pickImage("library")}
          onCamera={() => void composer.pickImage("camera")}
          onRemove={composer.removeImage}
          onPreview={uri => openImage([uri], 0)}
        />}
        bottomInset={insets.bottom}
        disabledReason={commentDisabledReason}
        interactionError={(like.error as Error | null)?.message ?? (save.error as Error | null)?.message}
        actions={
          <>
            <DetailAction
              icon={post.interaction.liked ? "heart" : "heart-outline"}
              tint={post.interaction.liked ? colors.danger : colors.textSecondary}
              label={formatCount(post.interaction.likeCount)}
              accessibilityLabel={`${post.interaction.liked ? "取消点赞" : "点赞"}，${post.interaction.likeCount}`}
              selected={post.interaction.liked}
              disabled={!canInteract || like.isPending}
              busy={like.isPending}
              onPress={() => like.mutate(!post.interaction.liked)}
            />
            <DetailAction
              icon={post.interaction.saved ? "bookmark" : "bookmark-outline"}
              tint={post.interaction.saved ? colors.brand : colors.textSecondary}
              label={formatCount(post.interaction.saveCount)}
              accessibilityLabel={`${post.interaction.saved ? "取消收藏" : "加入收藏"}，${post.interaction.saveCount}`}
              selected={post.interaction.saved}
              disabled={!canInteract || save.isPending}
              busy={save.isPending}
              onPress={() => save.mutate(!post.interaction.saved)}
            />
          </>
        }
        placeholder={
          post && (post.kind === "treehole" || post.featureType === "treehole")
            ? "匿名回应，不公开你的昵称…"
            : undefined
        }
      />

      <ActionSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={post.hasExplicitTitle && post.title ? post.title : "更多操作"}
        items={detailSheetItems}
      />

    </KeyboardAvoidingView>
  );
}

type CommentRow = { comment: PostCommentViewModel; depth: number };
type ArticleImage = { url: string; width?: number; height?: number };

/**
 * The reading surface.
 *
 * Split out of the screen so the header block reads as an article rather than
 * being buried in a list render function.
 */
function ArticleHeader({
  post,
  images,
  kindLabel,
  accent,
  originName,
  likeCount,
  commentCount,
  following,
  isOwn,
  onToggleFollow,
  onOpenImage,
  onOpenAuthor,
  commentsLoading,
  commentsPaused,
  commentsError,
  onRetryComments,
}: {
  post: ContentViewModel;
  images: ArticleImage[];
  kindLabel: string;
  accent: (typeof accents)[keyof typeof accents];
  originName?: string;
  likeCount: number;
  commentCount: number;
  following: boolean;
  isOwn: boolean;
  onToggleFollow: () => void;
  onOpenImage: (urls: string[], index: number) => void;
  onOpenAuthor: () => void;
  commentsLoading: boolean;
  commentsPaused: boolean;
  commentsError: boolean;
  onRetryComments: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const urls = images.map((image) => image.url);
  const fd = post.featureData ?? {};
  const isMarket = post.kind === "market" || post.featureType === "market";
  const isBuddy = post.kind === "buddy" || post.featureType === "buddy";
  const isTreehole = post.kind === "treehole" || post.featureType === "treehole";
  const kindTone = useContentKindTone(post.kind);
  const price = post.marketPricing?.sale || String(fd.price ?? "");
  const original = post.marketPricing?.original || String(fd.originalPrice ?? "");
  const condition = String(fd.condition ?? "");
  const location = String(fd.location ?? "");
  const bTime = String(fd.time ?? "");
  const bPlace = String(fd.location ?? "");
  const bHeadcount = String(fd.headcount ?? "");

  return (
    <>
    <View style={[styles.article, isTreehole && styles.articleLetter]}>
      <View style={styles.articleTopRow}>
        <View style={[styles.kindChip, { backgroundColor: kindTone.soft }]}>
          <Text style={[styles.kindChipText, { color: kindTone.ink }]}>{kindLabel}</Text>
        </View>
        {originName ? (
          <View style={[styles.originChip, isTreehole && styles.originChipLetter]}>
            <AppIcon name="people-outline" size={12} color={isTreehole ? colors.letterMuted : colors.textSecondary} />
            <Text style={[styles.originChipText, isTreehole && styles.originChipTextLetter]} numberOfLines={1}>
              {originName}
            </Text>
          </View>
        ) : null}
      </View>

      {post.hasExplicitTitle && post.title ? (
        <Text style={[styles.title, isTreehole && styles.titleLetter]}>{post.title}</Text>
      ) : null}

      <View style={styles.authorWrap}>
        <Pressable onPress={onOpenAuthor} disabled={post.author.anonymous || isTreehole || !post.author.id} style={styles.authorRow} accessibilityRole="button">
          <Avatar uri={post.author.anonymous || isTreehole ? undefined : post.author.avatarUrl} initials={post.author.anonymous || isTreehole ? "匿" : post.author.initials} size={44} />
          <View style={styles.authorText}>
            <View style={styles.authorNameRow}>
              <Text style={[styles.authorName, isTreehole && styles.authorNameLetter]} numberOfLines={1}>
                {isTreehole ? "匿名同学" : post.author.name}
              </Text>
              {!isTreehole && post.author.communityRole ? (
                <Badge label={post.author.communityRole.label} />
              ) : null}
              {!isTreehole ? <IdentityNameplate author={post.author} /> : null}
            </View>
            <MetaLine parts={[formatRelativeTime(post.createdAtIso ?? post.createdAt)]} />
          </View>
        </Pressable>
        {!isOwn && !post.author.anonymous && !isTreehole ? (
          <Pressable
            onPress={onToggleFollow}
            disabled={following}
            style={({ pressed }) => [
              styles.followMini,
              following && styles.followMiniActive,
              pressed && styles.followMiniPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={following ? "已关注" : "关注"}
          >
            <Text style={[styles.followMiniText, following && styles.followMiniTextActive]}>
              {following ? "已关注" : "关注"}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {(post.body?.trim() ? post.body : post.summary) ? (
        <Text style={[styles.body, isTreehole && styles.bodyLetter]}>{post.body?.trim() ? post.body : post.summary}</Text>
      ) : null}

      {images.length > 0 ? (
        <View style={styles.images}>
          {images.map((image, index) => (
            <Pressable
              key={`${image.url}-${index}`}
              onPress={() => onOpenImage(urls, index)}
              style={styles.imagePressable}
              accessibilityRole="imagebutton"
              accessibilityLabel="查看大图"
            >
              <SmartImage
                uri={image.url}
                kind={post.kind}
                title={post.title}
                contentFit="contain"
                style={[
                  styles.image,
                  // Use the intrinsic ratio when the server sent one so tall
                  // photos are not cropped into a letterbox.
                  image.width && image.height
                    ? { aspectRatio: image.width / image.height }
                    : { aspectRatio: 4 / 3 },
                ]}
              />
            </Pressable>
          ))}
        </View>
      ) : null}

      {post.tags.length > 0 ? (
        <View style={styles.tagRow}>
          {post.tags.map((tag) => (
            <Tag key={tag} label={`#${tag}`} />
          ))}
        </View>
      ) : null}

      {isMarket ? (
        <View style={styles.featureCard}>
          <View style={styles.marketPriceRow}>
            <Text style={styles.marketPrice}>
              <Text style={styles.marketYuan}>¥</Text> {price.replace(/^¥/, "")}
            </Text>
            {original ? (
              <Text style={styles.marketOriginal}>¥{original.replace(/^¥/, "")}</Text>
            ) : null}
            {condition ? (
              <View style={styles.condChip}>
                <Text style={styles.condChipText}>{condition}</Text>
              </View>
            ) : null}
          </View>
          {location ? (
            <View style={styles.featureMetaRow}>
              <AppIcon name="location-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.featureMetaText}>{location}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {isBuddy ? (
        <View style={styles.featureCard}>
          <View style={styles.buddyTitleRow}>
            <AppIcon name="people-circle-outline" size={18} color="#14B8A6" />
            <Text style={styles.buddyTitle}>搭子活动信息</Text>
          </View>
          {bTime ? (
            <View style={styles.featureMetaRow}>
              <AppIcon name="time-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.featureMetaText}>时间 · {bTime}</Text>
            </View>
          ) : null}
          {bPlace ? (
            <View style={styles.featureMetaRow}>
              <AppIcon name="location-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.featureMetaText}>地点 · {bPlace}</Text>
            </View>
          ) : null}
          {bHeadcount ? <Text style={styles.featureMetaText}>招募人数 · {bHeadcount}</Text> : null}
        </View>
      ) : null}
      {["errand", "skills", "lost"].includes(post.featureType ?? "") ? (
        <View style={styles.featureCard}>
          {describeFeaturePost({ id: post.contentId, type: post.featureType!, status: post.status ?? "", title: post.title, summary: post.summary, featureData: post.featureData ?? {} }).details.map(field => <Text key={field.label} style={styles.featureMetaText}>{field.label} · {field.value}</Text>)}
        </View>
      ) : null}
      <WorkflowActions post={post} />

      <View style={styles.statsRow}>
        <Text style={styles.statsText}>
          {formatCount(likeCount)} 赞 · {formatCount(commentCount)} 评论
        </Text>
      </View>

      <View style={styles.commentsSection}>
        <SectionLabel>
          {isTreehole ? "匿名回应" : commentCount > 0 ? `评论 ${formatCount(commentCount)}` : "评论"}
        </SectionLabel>
        {isTreehole ? (
          <Text style={styles.anonymousHint}>回应匿名展示，不会公开你的昵称。</Text>
        ) : null}
        {commentsLoading ? <LoadingState label={commentsPaused ? "评论读取暂时中断，恢复后会继续。" : "正在加载评论…"} /> : null}
        {commentsError ? <ErrorState onRetry={onRetryComments} /> : null}
      </View>
    </View>

    </>
  );
}

function DetailAction({
  icon,
  tint,
  label,
  accessibilityLabel,
  selected,
  disabled,
  busy,
  onPress,
}: {
  icon: IconName;
  tint: string;
  label: string;
  accessibilityLabel: string;
  selected: boolean;
  disabled: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.detailAction, disabled && styles.detailActionDisabled, pressed && !disabled && styles.detailActionPressed]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled, busy }}
    >
      <AppIcon name={icon} size={20} color={tint} />
      <Text style={[styles.detailActionLabel, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

/* ------------------------------------------------------------- composer --- */

function CommentComposer({
  inputRef,
  draft,
  onDraftChange,
  onSubmit,
  replyToName,
  onCancelReply,
  pending,
  error,
  needsDraftRecovery,
  recoveringDraft,
  onRetryDraftRecovery,
  bottomInset,
  placeholder,
  disabledReason,
  interactionError,
  actions,
  attachment,
  hasImage,
}: {
  inputRef: RefObject<TextInput | null>;
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  replyToName: string | null;
  onCancelReply: () => void;
  pending: boolean;
  error?: string;
  needsDraftRecovery: boolean;
  recoveringDraft: boolean;
  onRetryDraftRecovery: () => void;
  bottomInset: number;
  placeholder?: string;
  disabledReason?: string;
  interactionError?: string;
  actions: ReactNode;
  attachment: ReactNode;
  hasImage: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();

  const canSend = (draft.trim().length > 0 || hasImage) && !pending && !disabledReason;

  return (
    <View
      testID="post-detail-actions"
      style={[
        styles.composer,
        { paddingBottom: Math.max(bottomInset, spacing.sm) + spacing.xs },
      ]}
    >
      {replyToName ? (
        <View style={styles.replyChip}>
          <AppIcon name="arrow-undo-outline" size={13} color={colors.brand} />
          <Text style={styles.replyChipText} numberOfLines={1}>
            回复 {replyToName}
          </Text>
          <Pressable onPress={onCancelReply} hitSlop={8} accessibilityLabel="取消回复">
            <AppIcon name="close-circle" size={16} color={colors.textTertiary} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.composerRow}>
        <TextInput
          ref={inputRef}
          value={draft}
          onChangeText={onDraftChange}
          placeholder={disabledReason ?? (replyToName ? `回复 ${replyToName}…` : (placeholder ?? "写评论…"))}
          editable={!disabledReason}
          placeholderTextColor={colors.textTertiary}
          style={styles.composerInput}
          multiline
          maxLength={2000}
          accessibilityLabel="评论输入框"
        />
        {draft.trim() || hasImage || pending ? <Pressable
          onPress={onSubmit}
          disabled={!canSend}
          style={({ pressed }) => [
            styles.sendButton,
            !canSend && styles.sendDisabled,
            pressed && canSend && styles.sendPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="发送评论"
        >
          {pending ? (
            <ActivityIndicator size="small" color={colors.textInverse} />
          ) : (
            <AppIcon name="arrow-up" size={18} color={colors.textInverse} />
          )}
        </Pressable> : actions}
      </View>

      {attachment}

      {disabledReason ? <Text style={styles.composerHint}>{disabledReason}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.composerError}>{error}</Text> : null}
      {needsDraftRecovery ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={recoveringDraft ? "正在重试读取草稿" : "重试读取草稿"}
          accessibilityState={{ disabled: recoveringDraft, busy: recoveringDraft }}
          disabled={recoveringDraft}
          onPress={onRetryDraftRecovery}
          style={styles.draftRecoveryButton}
        >
          <Text style={styles.draftRecoveryText}>{recoveringDraft ? "正在重试…" : "重试读取草稿"}</Text>
        </Pressable>
      ) : null}
      {interactionError ? <Text accessibilityRole="alert" style={styles.composerError}>{interactionError}</Text> : null}
    </View>
  );
}

/* -------------------------------------------------------------- comments --- */

/** Turns the server's flat/parented comment list into ordered render rows. */
function flattenComments(comments: PostCommentViewModel[]): CommentRow[] {
  const byParent = new Map<string | null, PostCommentViewModel[]>();
  for (const comment of comments) {
    const key = comment.parentId ?? null;
    const bucket = byParent.get(key) ?? [];
    bucket.push(comment);
    byParent.set(key, bucket);
  }
  const rows: CommentRow[] = [];
  const seen = new Set<string>();
  const walk = (parentId: string | null, depth: number) => {
    for (const comment of byParent.get(parentId) ?? []) {
      seen.add(comment.id);
      rows.push({ comment, depth });
      // Only indent one level; deeper threads read as a flat list on mobile.
      walk(comment.id, Math.min(depth + 1, 1));
    }
  };
  walk(null, 0);
  // Orphaned replies (parent page-trimmed or filtered by moderation) would
  // otherwise vanish while the counter still includes them. Keep them visible
  // at top level instead of showing "N 评论" above an empty list.
  for (const comment of comments) {
    if (seen.has(comment.id)) continue;
    rows.push({ comment, depth: 0 });
  }
  return rows;
}

function CommentRowView({
  row,
  onReply,
  onOpenImage,
  onDelete,
  replyDisabled,
}: {
  row: CommentRow;
  onReply: (comment: PostCommentViewModel) => void;
  onOpenImage: (urls: string[], index: number) => void;
  onDelete: (comment: PostCommentViewModel) => void;
  replyDisabled: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();

  const { comment, depth } = row;
  const imageUrl = !comment.deleted ? resolveMediaUrl(comment.media?.publicUrl) : null;
  return (
    <View style={[styles.comment, depth > 0 && styles.commentNested]}>
      <Avatar uri={comment.author.avatarUrl} initials={comment.author.initials} size={32} />
      <View style={styles.commentBody}>
        <View style={styles.commentHead}>
          <Text style={styles.commentAuthor} numberOfLines={1}>
            {comment.author.name}
          </Text>
          <IdentityNameplate author={comment.author} />
          <Text style={styles.commentTime}>{formatRelativeTime(comment.createdAt)}</Text>
        </View>
        {comment.body ? <Text style={styles.commentText}>{comment.body}</Text> : null}
        {imageUrl ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="查看评论图片"
            onPress={() => onOpenImage([imageUrl], 0)}
            style={styles.commentMedia}
          >
            <SmartImage uri={imageUrl} kind="post" style={StyleSheet.absoluteFill} />
          </Pressable>
        ) : null}
        <Pressable onPress={() => onReply(comment)} disabled={replyDisabled} style={styles.commentReplyTarget} accessibilityRole="button" accessibilityState={{ disabled: replyDisabled }}>
          <Text style={styles.commentReply}>回复</Text>
        </Pressable>
        {comment.canDelete ? (
          <Pressable
            onPress={() => onDelete(comment)}
            style={styles.commentDelete}
            accessibilityRole="button"
            accessibilityLabel="删除这条评论"
            hitSlop={6}
          >
            <Text style={styles.commentDeleteText}>删除</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function formatCount(value: number) {
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)} 万`;
  return String(value ?? 0);
}

function useStyles() {
  const { colors, isDark } = useTheme();
  return StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.surface },
  headerMore: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: { paddingBottom: spacing.xl },
  article: {
    backgroundColor: colors.surface,
    paddingBottom: spacing.md,
  },
  articleLetter: {
    backgroundColor: colors.letter,
  },
  titleLetter: { color: colors.letterForeground },
  bodyLetter: { color: colors.letterForeground },
  authorNameLetter: { color: colors.letterForeground },
  originChipLetter: { backgroundColor: LETTER_SURFACE.raised },
  originChipTextLetter: { color: colors.letterMuted },
  articleTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  kindChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  kindChipText: {
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    fontWeight: "600",
  },
  originChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    maxWidth: "60%",
  },
  originChipText: {
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.textSecondary,
  },
  title: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    fontSize: fontSize.large,
    lineHeight: lineHeight.large,
    fontWeight: "700",
    color: colors.text,
    letterSpacing: -0.3,
  },
  authorWrap: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  authorRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  authorText: { marginLeft: spacing.sm + 2, flex: 1 },
  followMini: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    minWidth: 72,
    alignItems: "center",
    justifyContent: "center",
  },
  followMiniActive: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  followMiniPressed: { opacity: 0.85 },
  followMiniText: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.textInverse },
  followMiniTextActive: { color: colors.textSecondary },
  authorNameRow: { flexDirection: "row", alignItems: "center" },
  authorName: {
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    fontWeight: "600",
    color: colors.text,
    maxWidth: "64%",
  },
  body: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    fontSize: fontSize.bodyLarge,
    lineHeight: 28,
    color: colors.text,
  },
  images: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  imagePressable: {
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: colors.skeleton,
  },
  image: { width: "100%" },
  tagRow: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  featureCard: {
    marginTop: spacing.lg,
    marginHorizontal: spacing.lg,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  marketPriceRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  marketPrice: { fontSize: 26, fontWeight: "800", color: "#E8913A" },
  marketYuan: { fontSize: fontSize.footnote, fontWeight: "700" },
  marketOriginal: {
    fontSize: fontSize.footnote,
    color: colors.textTertiary,
    textDecorationLine: "line-through",
  },
  condChip: {
    marginLeft: "auto",
    backgroundColor: isDark ? "rgba(232,145,58,0.16)" : "#FBEBD8",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  condChipText: { fontSize: 11, fontWeight: "700", color: isDark ? "#F2C078" : "#8a5a1e" },
  featureMetaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  featureMetaText: { fontSize: fontSize.footnote, color: colors.textSecondary },
  anonymousHint: {
    marginTop: spacing.xs,
    paddingHorizontal: spacing.lg,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
  },
  buddyTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  buddyTitle: { fontSize: fontSize.body, fontWeight: "700", color: colors.text },
  statsRow: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  statsText: {
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.textTertiary,
  },
  detailAction: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    minHeight: 44,
    minWidth: 44,
    borderRadius: radius.md,
  },
  detailActionDisabled: { opacity: 0.5 },
  detailActionPressed: { opacity: 0.6 },
  detailActionLabel: {
    fontSize: fontSize.footnote,
    lineHeight: lineHeight.footnote,
    fontWeight: "500",
  },
  commentsSection: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  comment: {
    flexDirection: "row",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
  },
  commentNested: {
    paddingLeft: spacing.xl + spacing.lg,
    backgroundColor: colors.background,
  },
  commentBody: { flex: 1, marginLeft: spacing.sm + 2 },
  commentHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  commentAuthor: {
    fontSize: fontSize.footnote,
    lineHeight: lineHeight.footnote,
    fontWeight: "600",
    color: colors.text,
  },
  commentTime: {
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.textTertiary,
  },
  commentText: {
    marginTop: spacing.xs,
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    color: colors.text,
  },
  commentMedia: {
    marginTop: spacing.sm,
    width: "100%",
    maxWidth: 220,
    aspectRatio: 1.4,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  commentReply: {
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  commentReplyTarget: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: spacing.sm },
  commentDelete: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: spacing.sm },
  commentDeleteText: {
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.danger,
    fontWeight: "600",
  },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  replyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
    paddingBottom: spacing.sm,
  },
  replyChipText: {
    flex: 1,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.brand,
    fontWeight: "500",
  },
  composerRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 1,
    paddingBottom: spacing.sm,
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    color: colors.text,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  sendPressed: { backgroundColor: colors.brandPressed },
  sendDisabled: { backgroundColor: colors.borderStrong },
  composerHint: {
    marginTop: spacing.xs,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.textSecondary,
  },
  draftRecoveryButton: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: spacing.sm },
  draftRecoveryText: { color: colors.brandInk, fontSize: fontSize.footnote, fontWeight: "700" },
  composerError: {
    marginTop: spacing.xs,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
    color: colors.danger,
  },
  });
}
