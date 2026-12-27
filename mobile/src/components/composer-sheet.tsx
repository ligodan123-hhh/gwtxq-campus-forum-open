import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { mediaApi, type PostType } from "@/api/endpoints";
import { useSessionOperation } from "@/auth/use-session-operation";
import { ActionSheet } from "@/components/action-sheet";
import { Toast, type IconName } from "@/components/ui";
import { useCircles, useCreatePost, usePost, useUpdatePost } from "@/hooks/queries";
import {
  useLocalDrafts,
  type LocalDraft,
  type LocalDraftExtra,
} from "@/hooks/use-local-drafts";
import { hapticLight, hapticSelection } from "@/lib/haptics";
import { contentKindTone } from "@/theme/accent";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";

const MAX_IMAGES = 9;
const MAX_BODY = 2000;
const MAX_TITLE = 40;

/** Composer kinds (the carousel). "circle" is a destination, not a kind. */
type ComposerKind = Exclude<PostType, "circle">;

const KIND_META: Array<{ key: ComposerKind; label: string; icon: IconName }> = [
  { key: "daily", label: "日常", icon: "sunny-outline" },
  { key: "market", label: "闲置", icon: "pricetag-outline" },
  { key: "buddy", label: "搭子", icon: "people-outline" },
  { key: "lost", label: "失物", icon: "search-outline" },
  { key: "errand", label: "互助", icon: "bicycle-outline" },
  { key: "skills", label: "技能", icon: "bulb-outline" },
  { key: "treehole", label: "树洞", icon: "moon-outline" },
];

const CONDITION_OPTIONS = ["全新", "九成新", "八成新", "有使用痕迹"] as const;
const LOST_TYPE_OPTIONS = ["我丢了", "我捡到"] as const;
const VISIBILITY_OPTIONS: Array<{
  key: "public" | "followers" | "private";
  label: string;
  desc: string;
}> = [
  { key: "public", label: "公开", desc: "所有人可评论" },
  { key: "followers", label: "仅关注的人", desc: "关注你的同学可见" },
  { key: "private", label: "私密", desc: "仅自己可见" },
];

const COMMENT_PERMISSION_OPTIONS: Array<{
  key: "everyone" | "contacts" | "off";
  label: string;
}> = [
  { key: "everyone", label: "所有人" },
  { key: "contacts", label: "仅关注的人" },
  { key: "off", label: "关闭评论" },
];

const DISCLOSURE_OPTIONS: Array<{
  key: "original" | "ai_assisted" | "ai_generated" | "repost";
  label: string;
}> = [
  { key: "original", label: "原创" },
  { key: "ai_assisted", label: "AI 辅助" },
  { key: "ai_generated", label: "AI 生成" },
  { key: "repost", label: "转载" },
];

/** Tags are space/comma separated; the server accepts at most 10 × 30 chars. */
function parseTagsInput(value: string): string[] {
  const seen = new Set<string>();
  return value
    .split(/[,，\s]+/)
    .map((tag) => tag.trim().replace(/^#/, ""))
    .filter((tag) => tag.length > 0 && tag.length <= 30)
    .filter((tag) => (seen.has(tag) ? false : (seen.add(tag), true)))
    .slice(0, 10);
}

type PickedImage = {
  uri: string;
  mimeType: string;
  extension: "jpg" | "jpeg" | "png" | "webp";
  byteSize: number;
  width: number;
  height: number;
  mediaId?: string;
};

type ToastState = { visible: boolean; tone: "success" | "error" | "info"; message: string };

/**
 * 2.0 bottom-sheet composer.
 *
 * Replaces the 1.x full-page form: a dimmed backdrop + a 92%-tall sheet that
 * slides up over the current tab. Image-first (large dashed add tile + 3-col
 * thumb grid), a horizontal kind carousel with per-kind emotion colours, typed
 * extra fields (market / buddy / lost / errand), a 2000-char counter and a fixed
 * footer row (预览 / 草稿箱 / 保存草稿 / 发布).
 *
 * The host screen renders this directly over a transparent modal — see
 * compose-screen.tsx.
 */
export function ComposerSheet({
  onClose,
  initialCircleId,
  initialCircleName,
  initialKind,
  initialDraftId,
  editPostId,
}: {
  onClose: () => void;
  initialCircleId?: string | null;
  initialCircleName?: string | null;
  /** W3-B: deep-linked from a feature-circle FAB, pre-selects the kind. */
  initialKind?: ComposerKind | null;
  /** W9: deep-linked from the drafts box, restores a saved local draft on open. */
  initialDraftId?: string | null;
  /** W2: open in edit mode — load this post and submit via PATCH. */
  editPostId?: string | null;
}) {
  const colors = useColors();
  const keyboardInset = useKeyboardInset();
  const styles = useStyles();

  const insets = useSafeAreaInsets();
  const circles = useCircles();
  const createPost = useCreatePost();
  const updatePost = useUpdatePost();
  const drafts = useLocalDrafts();
  const sessionOperation = useSessionOperation();

  const isEdit = Boolean(editPostId);
  const editingPost = usePost(editPostId ?? "");

  const [kind, setKind] = useState<ComposerKind>(initialKind ?? "daily");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [images, setImages] = useState<PickedImage[]>([]);
  const [circleId, setCircleId] = useState<string | null>(initialCircleId ?? null);
  const [circleName, setCircleName] = useState<string | null>(initialCircleName ?? null);
  const [visibility, setVisibility] = useState<"public" | "followers" | "private">("public");
  // F05 双端对齐：评论权限 / 标签 / 内容标识 / 转载来源。
  const [commentPermission, setCommentPermission] = useState<"everyone" | "contacts" | "off">("everyone");
  const [tagsInput, setTagsInput] = useState("");
  const [contentDisclosure, setContentDisclosure] = useState<"original" | "ai_assisted" | "ai_generated" | "repost">("original");
  const [sourceNote, setSourceNote] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  // Typed extra fields.
  const [price, setPrice] = useState("");
  const [condition, setCondition] = useState<string>("九成新");
  const [campusLocation, setCampusLocation] = useState("");
  const [time, setTime] = useState("");
  const [place, setPlace] = useState("");
  const [headcount, setHeadcount] = useState("");
  const [lostType, setLostType] = useState<string>("我丢了");
  const [lostPlace, setLostPlace] = useState("");
  const [lostTime, setLostTime] = useState("");
  const [errandCategory, setErrandCategory] = useState("");
  const [errandPlace, setErrandPlace] = useState("");
  const [errandTime, setErrandTime] = useState("");
  const [reward, setReward] = useState("");

  const [destMenuOpen, setDestMenuOpen] = useState(false);
  const [circlePickerOpen, setCirclePickerOpen] = useState(false);
  const [draftBoxOpen, setDraftBoxOpen] = useState(false);
  const [toast, setToast] = useState<ToastState>({ visible: false, tone: "info", message: "" });

  const showToast = useCallback((tone: ToastState["tone"], message: string) => {
    setToast({ visible: true, tone, message });
  }, []);

  const joinedCircles = useMemo(
    () => (circles.data ?? []).filter((c) => c.viewer?.joined),
    [circles.data],
  );

  const overLimit = body.length > MAX_BODY;
  const canSubmit =
    (title.trim().length > 0 || body.trim().length > 0) && !overLimit && !busy && !uploading;

  const kindMeta = KIND_META.find((k) => k.key === kind) ?? KIND_META[0];
  const destLabel = circleId
    ? `发圈 · ${circleName ?? "圈子"}`
    : kindMeta.label === "日常"
      ? "发日常"
      : kindMeta.label;
  const destSub = circleId
    ? `发布到圈子「${circleName ?? ""}」`
    : "发布到个人主页；可见范围和评论权限以发布设置为准。";

  /* ------------------------------------------------------------ images --- */
  const pickImages = useCallback(async () => {
    if (!sessionOperation.isCurrent()) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!sessionOperation.isCurrent()) return;
    if (!permission.granted) {
      showToast("error", "需要相册权限才能添加图片，请在系统设置中允许。");
      return;
    }
    const remaining = MAX_IMAGES - images.length;
    if (remaining <= 0) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.85,
      exif: false,
    });
    if (!sessionOperation.isCurrent()) return;
    if (result.canceled) return;
    const picked: PickedImage[] = result.assets.map((asset) => ({
      uri: asset.uri,
      mimeType: asset.mimeType ?? "image/jpeg",
      extension: inferExtension(asset.mimeType ?? "image/jpeg", asset.uri),
      byteSize: asset.fileSize ?? 0,
      width: asset.width ?? 0,
      height: asset.height ?? 0,
    }));
    hapticSelection();
    setImages((current) => [...current, ...picked].slice(0, MAX_IMAGES));
  }, [images.length, showToast, sessionOperation]);

  const removeImage = useCallback((uri: string) => {
    hapticLight();
    setImages((current) => current.filter((item) => item.uri !== uri));
  }, []);

  /* ----------------------------------------------------------- drafts --- */
  const buildDraftExtra = useCallback((): LocalDraftExtra => {
    switch (kind) {
      case "market":
        return { price: price.trim(), condition, campusLocation: campusLocation.trim() };
      case "buddy":
        return { time: time.trim(), place: place.trim(), headcount: headcount.trim() };
      case "lost":
        return { lostType, lostPlace: lostPlace.trim(), lostTime: lostTime.trim() };
      case "errand":
        return {
          errandCategory: errandCategory.trim(),
          errandPlace: errandPlace.trim(),
          errandTime: errandTime.trim(),
          reward: reward.trim(),
        };
      default:
        return {};
    }
  }, [
    kind, price, condition, campusLocation, time, place, headcount,
    lostType, lostPlace, lostTime, errandCategory, errandPlace, errandTime, reward,
  ]);

  // Draft retention (新增): while the composer holds unsent text, debounce-save it
  // into the local draft store, and ask before discarding on close. Edit mode
  // never autosaves (the post already exists server-side); a successful publish
  // sets publishedRef so the trailing debounce tick cannot persist it as draft.
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const autoDraftIdRef = useRef<string | null>(null);
  const lastAutosavedRef = useRef<string | null>(null);
  const publishedRef = useRef(false);
  const hasContent = Boolean(title.trim() || body.trim());
  const bodyScrollRef = useRef<ScrollView>(null);

  // 展开设置后把可见性/评论权限/内容标识滚进视野：小屏上这些控件会落到
  // 底部操作栏之后，用户以为没有这些选项。
  useEffect(() => {
    if (!settingsOpen) {
      return;
    }
    const timer = setTimeout(() => {
      bodyScrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [settingsOpen]);

  const saveDraft = useCallback(async () => {
    if (!title.trim() && !body.trim()) {
      showToast("info", "先写点内容再存草稿");
      return;
    }
    const savedId = await draftsRef.current.save({
      id: autoDraftIdRef.current ?? undefined,
      kind,
      circleId,
      circleName,
      title: title.trim(),
      body: body.trim(),
      visibility,
      extra: buildDraftExtra(),
    });
    autoDraftIdRef.current = savedId;
    hapticLight();
    showToast("success", "已保存草稿");
  }, [title, body, kind, circleId, circleName, visibility, buildDraftExtra, showToast]);

  useEffect(() => {
    if (isEdit || !hasContent || !drafts.hydrated || publishedRef.current) return;
    const extra = buildDraftExtra();
    const signature = JSON.stringify([kind, circleId, circleName, title.trim(), body.trim(), visibility, extra]);
    if (signature === lastAutosavedRef.current) return;
    const timer = setTimeout(() => {
      if (publishedRef.current) return;
      void draftsRef.current
        .save({
          id: autoDraftIdRef.current ?? undefined,
          kind,
          circleId,
          circleName,
          title: title.trim(),
          body: body.trim(),
          visibility,
          extra,
        })
        .then((savedId) => {
          autoDraftIdRef.current = savedId;
          lastAutosavedRef.current = signature;
        })
        .catch(() => {
          // Autosave is best effort; the explicit 保存草稿 button still works.
        });
    }, 1200);
    return () => clearTimeout(timer);
  }, [isEdit, hasContent, drafts.hydrated, kind, circleId, circleName, title, body, visibility, buildDraftExtra]);

  const keepDraftAndClose = useCallback(() => {
    void draftsRef.current
      .save({
        id: autoDraftIdRef.current ?? undefined,
        kind,
        circleId,
        circleName,
        title: title.trim(),
        body: body.trim(),
        visibility,
        extra: buildDraftExtra(),
      })
      .then((savedId) => {
        autoDraftIdRef.current = savedId;
        showToast("success", "已保存草稿");
        onClose();
      })
      .catch(() => onClose());
  }, [kind, circleId, circleName, title, body, visibility, buildDraftExtra, showToast, onClose]);

  const requestClose = useCallback(() => {
    if (busy || uploading) return;
    if (isEdit || !hasContent) {
      onClose();
      return;
    }
    Alert.alert("保留草稿？", "这段内容还没发布，可以先存进草稿箱，下次接着写。", [
      { text: "继续编辑", style: "cancel" },
      { text: "不保存", style: "destructive", onPress: onClose },
      { text: "保留草稿", onPress: keepDraftAndClose },
    ]);
  }, [busy, uploading, isEdit, hasContent, keepDraftAndClose, onClose]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      requestClose();
      return true;
    });
    return () => subscription.remove();
  }, [requestClose]);

  const applyDraft = useCallback(
    (draft: LocalDraft) => {
      setKind((draft.kind as ComposerKind) ?? "daily");
      setTitle(draft.title ?? "");
      setBody(draft.body ?? "");
      setCircleId(draft.circleId);
      setCircleName(draft.circleName);
      setVisibility(draft.visibility ?? "public");
      const e = draft.extra ?? {};
      setPrice(e.price ?? "");
      setCondition(e.condition ?? "九成新");
      setCampusLocation(e.campusLocation ?? "");
      setTime(e.time ?? "");
      setPlace(e.place ?? "");
      setHeadcount(e.headcount ?? "");
      setLostType(e.lostType ?? "我丢了");
      setLostPlace(e.lostPlace ?? "");
      setLostTime(e.lostTime ?? "");
      setErrandCategory(e.errandCategory ?? "");
      setErrandPlace(e.errandPlace ?? "");
      setErrandTime(e.errandTime ?? "");
      setReward(e.reward ?? "");
      setDraftBoxOpen(false);
      setPreviewMode(false);
      hapticSelection();
      showToast("success", "已回填草稿");
    },
    [showToast],
  );

  // W9: when opened from the drafts box (`initialDraftId`), restore that draft
  // once the local store has hydrated. Guard with a ref so a re-render never
  // double-applies.
  const appliedDraftRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialDraftId || !drafts.hydrated) return;
    if (appliedDraftRef.current === initialDraftId) return;
    const target = drafts.drafts.find((d) => d.id === initialDraftId);
    if (!target) return;
    appliedDraftRef.current = initialDraftId;
    applyDraft(target);
  }, [initialDraftId, drafts.hydrated, drafts.drafts, applyDraft]);

  // W2 edit mode: load the post once and prefill every field. The post's type
  // and circle are immutable via PATCH, so the kind carousel / destination menu
  // are hidden and the typed extra fields are restored from featureData.
  const appliedEditRef = useRef<string | null>(null);
  useEffect(() => {
    if (!editPostId || !editingPost.data) return;
    if (appliedEditRef.current === editPostId) return;
    appliedEditRef.current = editPostId;
    const p = editingPost.data;
    const ft = (p.featureType ?? "daily") as ComposerKind;
    setKind(KIND_META.some((k) => k.key === ft) ? ft : "daily");
    setTitle(p.title ?? "");
    setBody(p.body ?? p.summary ?? "");
    if (p.source?.type === "circle" && p.source?.name) {
      setCircleName(p.source.name);
    }
    setImages(
      (p.media ?? [])
        .filter((m) => m.publicUrl)
        .map((m) => ({
          uri: m.publicUrl as string,
          mimeType: "image/jpeg",
          extension: "jpg" as const,
          byteSize: 0,
          width: m.width ?? 0,
          height: m.height ?? 0,
          mediaId: m.id,
        })),
    );
    const fd = (p.featureData ?? {}) as Record<string, unknown>;
    setPrice(asStr(fd.price).replace(/^¥\s*/, ""));
    setCondition(asStr(fd.condition) || "九成新");
    setCampusLocation(asStr(fd.location));
    setTime(asStr(fd.time));
    setPlace(asStr(fd.location));
    setHeadcount(asStr(fd.headcount));
    setLostType(asStr(fd.lostType) || "我丢了");
    setLostPlace(asStr(fd.location));
    setLostTime(asStr(fd.time));
    setErrandCategory(asStr(fd.category));
    setErrandPlace(asStr(fd.location));
    setErrandTime(asStr(fd.deadline));
    setReward(asStr(fd.reward));
  }, [editPostId, editingPost.data]);

  /* ------------------------------------------------------------ publish --- */
  const buildFeatureData = useCallback((): Record<string, unknown> | undefined => {
    const out: Record<string, unknown> = {};
    if (kind === "market") {
      if (price.trim()) out.price = price.trim().startsWith("¥") ? price.trim() : `¥${price.trim()}`;
      if (condition) out.condition = condition;
      if (campusLocation.trim()) out.location = campusLocation.trim();
    } else if (kind === "buddy") {
      if (time.trim()) out.time = time.trim();
      if (place.trim()) out.location = place.trim();
      if (headcount.trim()) out.headcount = headcount.trim();
    } else if (kind === "lost") {
      out.lostType = lostType;
      if (lostPlace.trim()) out.location = lostPlace.trim();
      if (lostTime.trim()) out.time = lostTime.trim();
    } else if (kind === "errand") {
      if (errandCategory.trim()) out.category = errandCategory.trim();
      if (errandPlace.trim()) out.location = errandPlace.trim();
      if (errandTime.trim()) out.deadline = errandTime.trim();
      if (reward.trim()) out.reward = reward.trim();
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }, [kind, price, condition, campusLocation, time, place, headcount, lostType, lostPlace, lostTime, errandCategory, errandPlace, errandTime, reward]);

  const submit = useCallback(async () => {
    const text = body.trim();
    if (!canSubmit) return;
    try {
      sessionOperation.check();
      setBusy(true);
      // Upload any asset without a confirmed media id.
      setUploading(true);
      const mediaIds: string[] = [];
      for (const image of images) {
        if (image.mediaId) {
          mediaIds.push(image.mediaId);
          continue;
        }
        const ticket = await mediaApi.requestUpload({
          mimeType: image.mimeType,
          byteSize: image.byteSize || 1,
          purpose: "post",
          extension: image.extension,
        });
        sessionOperation.check();
        const response = await fetch(image.uri);
        sessionOperation.check();
        const bytes = await response.arrayBuffer();
        sessionOperation.check();
        await mediaApi.uploadBinary(ticket, bytes, image.mimeType);
        sessionOperation.check();
        const completed = await mediaApi.complete({
          mediaId: ticket.mediaId ?? ticket.key,
          width: image.width || undefined,
          height: image.height || undefined,
        });
        sessionOperation.check();
        mediaIds.push(completed.id);
      }
      setUploading(false);
      sessionOperation.check();

      const explicitTitle = title.trim();
      const resolved = explicitTitle
        ? { title: explicitTitle.slice(0, MAX_TITLE), summary: text.slice(0, 500) }
        : splitTitle(text);

      if (isEdit && editPostId) {
        // In edit mode mediaIds replaces the whole set; the first image is the
        // cover. Omit visibility/tags so the server keeps their existing values.
        await updatePost.mutateAsync({
          id: editPostId,
          assertSession: sessionOperation.check,
          body: {
            title: resolved.title,
            summary: resolved.summary,
            body: text,
            mediaIds,
            coverMediaId: mediaIds[0] ?? null,
            featureData: buildFeatureData(),
          },
        });
        sessionOperation.check();
        hapticLight();
        showToast("success", "已保存修改");
      } else {
        const created = await createPost.mutateAsync({
          assertSession: sessionOperation.check,
          type: kind,
          title: resolved.title,
          summary: resolved.summary,
          body: text,
          circleId: circleId,
          mediaIds,
          visibility,
          commentPermission,
          contentDisclosure,
          sourceNote: contentDisclosure === "repost" ? sourceNote.trim() : "",
          tags: parseTagsInput(tagsInput),
          featureData: buildFeatureData(),
          anonymous: kind === "treehole",
        });
        sessionOperation.check();
        hapticLight();
        showToast("success", created.auditStatus === "pending" ? "已提交审核，通过后出现在大厅" : "发布成功");
      }
      // Published content must not linger in the draft box: mark it before the
      // pending autosave timer can fire, then let the toast render and close.
      publishedRef.current = true;
      setTimeout(() => { if (sessionOperation.isCurrent()) onClose(); }, 260);
    } catch (submitError) {
      if (!sessionOperation.isCurrent()) return;
      setUploading(false);
      setBusy(false);
      showToast("error", (submitError as Error).message || "发布失败，请稍后重试。");
    }
  }, [body, title, images, kind, circleId, visibility, canSubmit, createPost, updatePost, isEdit, editPostId, buildFeatureData, onClose, showToast, sessionOperation]);

  /* ------------------------------------------------------------- render --- */
  return (
    <View style={styles.root}>
      <Pressable style={styles.backdrop} onPress={requestClose} accessibilityLabel="关闭发布器" />

      <KeyboardAvoidingView
        style={[styles.sheet, { height: Math.min(SCREEN_H * 0.92, SCREEN_H - insets.top - spacing.sm), paddingBottom: keyboardInset }]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* top bar */}
        <View style={styles.topBar}>
          <View style={styles.handle} />
          <View style={styles.barRow}>
            <Pressable
              onPress={requestClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="关闭"
            >
              <AppIcon name="close" size={18} color={colors.textSecondary} />
            </Pressable>
            <Text style={styles.barTitle}>{isEdit ? "编辑内容" : "发布"}</Text>
            <View style={styles.closeBtn} />
          </View>
        </View>

        {isEdit && editingPost.isLoading ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator size="large" color={colors.brand} />
            <Text style={{ marginTop: spacing.md, color: colors.textTertiary, fontSize: fontSize.caption }}>
              正在加载帖子…
            </Text>
          </View>
        ) : previewMode ? (
          <PreviewPane
            title={title}
            body={body}
            images={images}
            onEdit={() => setPreviewMode(false)}
          />
        ) : (
          <>
            <ScrollView
              ref={bodyScrollRef}
              style={styles.scroll}
              contentContainerStyle={{ paddingBottom: spacing.xl }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
              showsVerticalScrollIndicator={false}
            >
              {/* destination */}
              <View style={styles.destRow}>
                {isEdit ? (
                  <>
                    <View style={[styles.destChip, { opacity: 0.7 }]} pointerEvents="none">
                      <Text style={styles.destChipText} numberOfLines={1}>
                        {circleName ? `发圈 · ${circleName}` : kindMeta.label}
                      </Text>
                      <AppIcon name="lock-closed-outline" size={12} color={colors.brandInk} />
                    </View>
                  </>
                ) : (
                  <>
                    <Pressable
                      onPress={() => {
                        hapticSelection();
                        setDestMenuOpen(true);
                      }}
                      style={({ pressed }) => [styles.destChip, pressed && { opacity: 0.85 }]}
                      accessibilityRole="button"
                      accessibilityLabel="切换发布去向"
                    >
                      <Text style={styles.destChipText} numberOfLines={1}>
                        {destLabel}
                      </Text>
                      <AppIcon name="chevron-down" size={13} color={colors.brandInk} />
                    </Pressable>
                  </>
                )}
                <Pressable
                  onPress={() => setInstructionsOpen(open => !open)}
                  style={styles.instructionsToggle}
                  accessibilityRole="button"
                  accessibilityLabel={instructionsOpen ? "收起发布说明" : "展开发布说明"}
                  accessibilityState={{ expanded: instructionsOpen }}
                >
                  <Text style={styles.destSub}>发布说明</Text>
                  <AppIcon name={instructionsOpen ? "chevron-up" : "chevron-down"} size={14} color={colors.textSecondary} />
                </Pressable>
              </View>
              {instructionsOpen ? (
                <View style={styles.compliance}>
                  <Text style={styles.complianceText}>
                    {isEdit ? "编辑模式不能更改发布去向与类型，保存后即时生效。" : destSub}
                  </Text>
                  <Text style={styles.complianceText}>
                    发布即表示你愿意遵守 <Text style={styles.complianceLink}>社区规范</Text>
                    ；转载、AI 内容和来源请如实标注。
                  </Text>
                </View>
              ) : null}

              {/* treehole anonymity notice (W3-B) */}
              {kind === "treehole" && !isEdit ? (
                <View style={styles.anonNotice}>
                  <AppIcon name="eye-off-outline" size={14} color="#6366F1" />
                  <Text style={styles.anonNoticeText}>
                    树洞内容完全匿名，你的昵称和头像不会显示。
                  </Text>
                </View>
              ) : null}

              {/* circle picker (when 发圈) */}
              {!isEdit && (circlePickerOpen || circleId) ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipRow}
                  keyboardShouldPersistTaps="handled"
                >
                  <Pressable
                    onPress={() => {
                      setCircleId(null);
                      setCircleName(null);
                      setCirclePickerOpen(false);
                    }}
                    style={[
                      styles.circleChip,
                      !circleId && { backgroundColor: colors.brandSoft, borderColor: colors.brand },
                    ]}
                  >
                    <Text
                      style={[
                        styles.circleChipText,
                        !circleId && { color: colors.brandInk, fontWeight: "700" },
                      ]}
                    >
                      大厅
                    </Text>
                  </Pressable>
                  {joinedCircles.map((c) => {
                    const active = c.id === circleId;
                    return (
                      <Pressable
                        key={c.id}
                        onPress={() => {
                          hapticSelection();
                          setCircleId(c.id);
                          setCircleName(c.name);
                        }}
                        style={[
                          styles.circleChip,
                          active && { backgroundColor: colors.brandSoft, borderColor: colors.brand },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.circleChipText,
                            active && { color: colors.brandInk, fontWeight: "700" },
                          ]}
                        >
                          {c.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              {/* kind carousel */}
              {!isEdit ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.kindRow}
                keyboardShouldPersistTaps="handled"
              >
                {KIND_META.map((k) => {
                  const active = k.key === kind;
                  const t = contentKindTone(k.key);
                  return (
                    <Pressable
                      key={k.key}
                      onPress={() => {
                        hapticSelection();
                        setKind(k.key);
                      }}
                      style={[
                        styles.kindCard,
                        active && { borderColor: colors.brand },
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={[styles.kindIcon, { backgroundColor: t.soft }]}>
                        <AppIcon name={k.icon} size={19} color={t.base} />
                      </View>
                      <Text
                        style={[styles.kindLabel, active && { color: colors.brandInk, fontWeight: "700" }]}
                        numberOfLines={1}
                      >
                        {k.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              ) : null}

              {/* media zone */}
              <View style={styles.mediaZone}>
                {images.length < MAX_IMAGES ? (
                  <Pressable
                    onPress={pickImages}
                    style={({ pressed }) => [styles.mediaAdd, pressed && { backgroundColor: colors.surfaceMuted }]}
                    accessibilityRole="button"
                    accessibilityLabel="选择图片"
                  >
                    <View style={styles.mediaAddCam}>
                      <AppIcon name="camera-outline" size={18} color={colors.textTertiary} />
                    </View>
                    <Text style={styles.mediaAddText}>选择图片</Text>
                  </Pressable>
                ) : null}

                {images.length > 0 ? (
                  <View style={styles.thumbGrid}>
                    {images.map((image, index) => (
                      <View key={image.uri} style={styles.thumb}>
                        <Image
                          source={{ uri: image.uri }}
                          style={styles.thumbImg}
                          contentFit="cover"
                          transition={120}
                          cachePolicy="memory-disk"
                        />
                        {index === 0 ? (
                          <View style={styles.coverBadge}>
                            <Text style={styles.coverBadgeText}>封面</Text>
                          </View>
                        ) : null}
                        <Pressable
                          onPress={() => removeImage(image.uri)}
                          style={styles.thumbDel}
                          hitSlop={4}
                          accessibilityLabel="移除图片"
                        >
                          <AppIcon name="close" size={12} color={colors.textInverse} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Text style={styles.mediaHint}>
                  最多 {MAX_IMAGES} 张，第一张作为封面
                </Text>
              </View>

              {/* title */}
              <TextInput
                value={title}
                onChangeText={(v) => setTitle(v.slice(0, MAX_TITLE))}
                placeholder="例如：今天图书馆三楼终于有空位了"
                placeholderTextColor={colors.textTertiary}
                style={styles.titleInput}
                maxLength={MAX_TITLE}
                returnKeyType="next"
                accessibilityLabel="标题"
              />

              {/* body */}
              <TextInput
                value={body}
                onChangeText={setBody}
                placeholder="发生了什么？你有什么感受，或者想听听大家怎么想？"
                placeholderTextColor={colors.textTertiary}
                style={styles.bodyInput}
                multiline
                textAlignVertical="top"
                maxLength={MAX_BODY + 20}
                accessibilityLabel="正文"
              />
              <Text style={[styles.counter, overLimit && { color: colors.danger }]}>
                {body.length} / {MAX_BODY} 字
              </Text>
              <Text style={styles.helper}>
                把时间、地点和你最想说的一句话写清楚，更容易收到回应。
              </Text>

              {/* F05: tags (space/comma separated, max 10 × 30 chars) */}
              <TextInput
                value={tagsInput}
                onChangeText={setTagsInput}
                placeholder="标签：用空格或逗号分隔，例如 图书馆 自习"
                placeholderTextColor={colors.textTertiary}
                style={styles.tagsInput}
                maxLength={200}
                accessibilityLabel="标签"
              />
              {parseTagsInput(tagsInput).length > 0 ? (
                <View style={styles.tagPreviewRow}>
                  {parseTagsInput(tagsInput).map((tag) => (
                    <View key={tag} style={[styles.tagChip, { backgroundColor: colors.surfaceMuted }]}>
                      <Text style={[styles.tagChipText, { color: colors.textSecondary }]}>#{tag}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {/* typed extra fields */}
              {kind === "market" ? (
                <ExtraCard>
                  <ExtraRow label="价格">
                    <TextInput
                      value={price}
                      onChangeText={setPrice}
                      placeholder="￥ 例如 450"
                      placeholderTextColor={colors.textTertiary}
                      keyboardType="number-pad"
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                  <ExtraRow label="成色">
                    <View style={styles.pillWrap}>
                      {CONDITION_OPTIONS.map((c) => (
                        <Pill
                          key={c}
                          label={c}
                          active={condition === c}
                          tone={contentKindTone("market")}
                          onPress={() => {
                            hapticSelection();
                            setCondition(c);
                          }}
                        />
                      ))}
                    </View>
                  </ExtraRow>
                  <ExtraRow label="校区位置">
                    <TextInput
                      value={campusLocation}
                      onChangeText={setCampusLocation}
                      placeholder="例如：北校区北苑宿舍"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                </ExtraCard>
              ) : null}

              {kind === "buddy" ? (
                <ExtraCard>
                  <ExtraRow label="时间">
                    <TextInput
                      value={time}
                      onChangeText={setTime}
                      placeholder="例如：周六下午 2-4 点"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                  <ExtraRow label="地点">
                    <TextInput
                      value={place}
                      onChangeText={setPlace}
                      placeholder="例如：北校区体育馆"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                  <ExtraRow label="目标人数">
                    <TextInput
                      value={headcount}
                      onChangeText={setHeadcount}
                      placeholder="例如：还差 2 人"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                </ExtraCard>
              ) : null}

              {kind === "lost" ? (
                <ExtraCard>
                  <ExtraRow label="类型">
                    <View style={styles.pillWrap}>
                      {LOST_TYPE_OPTIONS.map((c) => (
                        <Pill
                          key={c}
                          label={c}
                          active={lostType === c}
                          tone={contentKindTone("lost")}
                          onPress={() => {
                            hapticSelection();
                            setLostType(c);
                          }}
                        />
                      ))}
                    </View>
                  </ExtraRow>
                  <ExtraRow label="地点">
                    <TextInput
                      value={lostPlace}
                      onChangeText={setLostPlace}
                      placeholder="例如：二教门口"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                  <ExtraRow label="时间">
                    <TextInput
                      value={lostTime}
                      onChangeText={setLostTime}
                      placeholder="例如：昨天傍晚"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                </ExtraCard>
              ) : null}

              {kind === "errand" ? (
                <ExtraCard>
                  <ExtraRow label="类型">
                    <TextInput
                      value={errandCategory}
                      onChangeText={setErrandCategory}
                      placeholder="例如：代取快递"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                  <ExtraRow label="地点">
                    <TextInput
                      value={errandPlace}
                      onChangeText={setErrandPlace}
                      placeholder="例如：菜鸟驿站"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                  <ExtraRow label="期望时间">
                    <TextInput
                      value={errandTime}
                      onChangeText={setErrandTime}
                      placeholder="例如：今天 18:00 前"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                  <ExtraRow label="报酬">
                    <TextInput
                      value={reward}
                      onChangeText={setReward}
                      placeholder="非现金，例如：请喝饮料"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.extraInput}
                    />
                  </ExtraRow>
                </ExtraCard>
              ) : null}

              {/* settings */}
              {isEdit ? null : (
              <>
              <Pressable
                onPress={() => setSettingsOpen((v) => !v)}
                style={styles.settingsRow}
                accessibilityRole="button"
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingsTitle}>
                    {VISIBILITY_OPTIONS.find((v) => v.key === visibility)?.label ?? "公开"} · 立即发布
                  </Text>
                  <Text style={styles.settingsDetail}>
                    {VISIBILITY_OPTIONS.find((v) => v.key === visibility)?.desc ?? "所有人可评论"}
                  </Text>
                </View>
                <AppIcon
                  name={settingsOpen ? "chevron-up" : "chevron-down"}
                  size={16}
                  color={colors.textTertiary}
                />
              </Pressable>
              {settingsOpen ? (
                <View style={styles.visibilityWrap}>
                  <View style={styles.pillRow}>
                    {VISIBILITY_OPTIONS.map((v) => (
                      <Pill
                        key={v.key}
                        label={v.label}
                        active={visibility === v.key}
                        tone={colors.brand}
                        onPress={() => {
                          hapticSelection();
                          setVisibility(v.key);
                        }}
                      />
                    ))}
                  </View>
                  <Text style={styles.settingsSectionLabel}>谁可以评论</Text>
                  <View style={styles.pillRow}>
                    {COMMENT_PERMISSION_OPTIONS.map((option) => (
                      <Pill
                        key={option.key}
                        label={option.label}
                        active={commentPermission === option.key}
                        tone={colors.brand}
                        onPress={() => {
                          hapticSelection();
                          setCommentPermission(option.key);
                        }}
                      />
                    ))}
                  </View>
                  <Text style={styles.settingsSectionLabel}>内容标识</Text>
                  <View style={styles.pillRow}>
                    {DISCLOSURE_OPTIONS.map((option) => (
                      <Pill
                        key={option.key}
                        label={option.label}
                        active={contentDisclosure === option.key}
                        tone={colors.brand}
                        onPress={() => {
                          hapticSelection();
                          setContentDisclosure(option.key);
                        }}
                      />
                    ))}
                  </View>
                  {contentDisclosure === "repost" ? (
                    <TextInput
                      value={sourceNote}
                      onChangeText={(v) => setSourceNote(v.slice(0, 500))}
                      placeholder="转载来源，例如：原文链接或作者"
                      placeholderTextColor={colors.textTertiary}
                      style={styles.sourceInput}
                      maxLength={500}
                      accessibilityLabel="转载来源"
                    />
                  ) : null}
                </View>
              ) : null}
              </>
              )}
            </ScrollView>

            {/* footer */}
            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm }]}>
              <View style={styles.footerActions}>
                <Pressable
                  onPress={() => setPreviewMode(true)}
                  style={styles.ghostBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.ghostText}>预览</Text>
                </Pressable>
                {isEdit ? null : (
                  <Pressable
                    onPress={() => setDraftBoxOpen(true)}
                    style={styles.ghostBtn}
                    accessibilityRole="button"
                  >
                    <Text style={styles.ghostText}>草稿箱</Text>
                  </Pressable>
                )}
                {isEdit ? null : (
                  <Pressable
                    onPress={saveDraft}
                    style={styles.ghostBtn}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.ghostText, { color: colors.brandInk }]}>保存草稿</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={submit}
                  disabled={!canSubmit}
                  style={[
                    styles.primaryBtn,
                    !canSubmit && { backgroundColor: "#C7D2CD" },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canSubmit }}
                >
                  {uploading || busy ? (
                    <ActivityIndicator size="small" color={colors.textInverse} />
                  ) : (
                    <Text style={styles.primaryText}>{isEdit ? "保存修改" : "发布"}</Text>
                  )}
                </Pressable>
              </View>
              {!canSubmit && !overLimit ? (
                <Text style={styles.footerHint}>还需补充：标题或正文</Text>
              ) : overLimit ? (
                <Text style={[styles.footerHint, { color: colors.danger }]}>
                  已超出 {MAX_BODY} 字，请删减后再发布
                </Text>
              ) : null}
            </View>
          </>
        )}
      </KeyboardAvoidingView>

      {/* destination menu */}
      <ActionSheet
        visible={destMenuOpen}
        onClose={() => setDestMenuOpen(false)}
        title="选择发布去向"
        items={[
          {
            key: "hall",
            label: "发日常（大厅）",
            description: "发布到大厅；可见范围和评论权限以发布设置为准。",
            icon: "sunny-outline",
            onSelect: () => {
              setKind("daily");
              setCircleId(null);
              setCircleName(null);
              setCirclePickerOpen(false);
            },
          },
          {
            key: "circle",
            label: "发圈（选择圈子）",
            description: "把内容发布到你加入的圈子",
            icon: "people-outline",
            onSelect: () => setCirclePickerOpen(true),
          },
          ...KIND_META.filter((k) => k.key !== "daily").map((k) => ({
            key: k.key,
            label: k.label,
            description: "大厅帖，带类型化字段",
            icon: k.icon,
            onSelect: () => {
              setKind(k.key);
              setCircleId(null);
              setCircleName(null);
              setCirclePickerOpen(false);
            },
          })),
        ]}
      />

      {/* draft box */}
      <ActionSheet
        visible={draftBoxOpen}
        onClose={() => setDraftBoxOpen(false)}
        title="草稿箱"
        description={drafts.drafts.length === 0 ? "还没有草稿，写完点「保存草稿」即可。" : undefined}
        items={drafts.drafts.slice(0, 10).map((d) => ({
          key: d.id,
          label: d.title || d.body.slice(0, 18) || "未命名草稿",
          description: `${kindLabelOf(d.kind)} · ${new Date(d.savedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}`,
          icon: "document-text-outline" as IconName,
          onSelect: () => applyDraft(d),
        }))}
      />

      <Toast
        visible={toast.visible}
        tone={toast.tone}
        message={toast.message}
        onDismiss={() => setToast((t) => ({ ...t, visible: false }))}
      />
    </View>
  );
}

/* ------------------------------------------------------------- pieces --- */

function ExtraCard({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const styles = useStyles();

  return <View style={styles.extraCard}>{children}</View>;
}

function ExtraRow({ label, children }: { label: string; children: React.ReactNode }) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={styles.extraRow}>
      <Text style={styles.extraLabel}>{label}</Text>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

function Pill({
  label,
  active,
  tone,
  onPress,
}: {
  label: string;
  active: boolean;
  tone: { base: string; soft: string; ink: string } | string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  const base = typeof tone === "string" ? tone : tone.base;
  const soft = typeof tone === "string" ? `${tone}1A` : tone.soft;
  const ink = typeof tone === "string" ? tone : tone.ink;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.pill,
        active ? { backgroundColor: soft, borderColor: base } : null,
      ]}
    >
      <Text style={[styles.pillText, active && { color: ink, fontWeight: "700" }]}>{label}</Text>
    </Pressable>
  );
}

function PreviewPane({
  title,
  body,
  images,
  onEdit,
}: {
  title: string;
  body: string;
  images: PickedImage[];
  onEdit: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={{ padding: spacing.lg }}>
      <Text style={[styles.titleInput, { paddingTop: 0 }]}>{title.trim() || "（无标题）"}</Text>
      {images.length > 0 ? (
        <View style={[styles.thumbGrid, { marginTop: spacing.md }]}>
          {images.map((img) => (
            <View key={img.uri} style={styles.thumb}>
              <Image source={{ uri: img.uri }} style={styles.thumbImg} contentFit="cover" />
            </View>
          ))}
        </View>
      ) : null}
      <Text style={[styles.bodyInput, { minHeight: 80 }]}>{body.trim() || "（还没有正文）"}</Text>
      <Pressable onPress={onEdit} style={[styles.ghostBtn, { marginTop: spacing.lg }]}>
        <Text style={styles.ghostText}>返回编辑</Text>
      </Pressable>
    </ScrollView>
  );
}

/* -------------------------------------------------------------- helpers --- */

function asStr(v: unknown): string {
  return typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
}

function splitTitle(text: string): { title: string; summary: string } {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim().length > 0) ?? text;
  const trimmed = firstLine.trim();
  if (trimmed.length <= 30) {
    const rest = text.replace(trimmed, "").trim();
    return { title: trimmed, summary: rest.slice(0, 500) };
  }
  const sentence = trimmed.split(/[。！？!?.]/)[0]?.trim() || trimmed;
  const title = sentence.slice(0, 30);
  return { title, summary: text.replace(title, "").trim().slice(0, 500) };
}

function inferExtension(
  mimeType: string,
  uri: string,
): "jpg" | "jpeg" | "png" | "webp" {
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("webp")) return "webp";
  if (mimeType.includes("jpeg")) return "jpeg";
  const match = /\.([a-z0-9]+)$/i.exec(uri);
  const ext = match?.[1]?.toLowerCase();
  if (ext === "png" || ext === "webp" || ext === "jpeg" || ext === "jpg") return ext;
  return "jpg";
}

function kindLabelOf(kind: string): string {
  const found = KIND_META.find((k) => k.key === kind);
  return found?.label ?? "日常";
}

const { height: SCREEN_H } = Dimensions.get("window");

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", backgroundColor: "transparent" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.42)" },
  sheet: {
    height: SCREEN_H * 0.92,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: "hidden",
  },
  topBar: { paddingTop: spacing.xs, backgroundColor: colors.surface },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D5DBDD",
    marginBottom: spacing.xs,
  },
  barRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  barTitle: { fontSize: fontSize.title, fontWeight: "800", color: colors.text },

  scroll: { flex: 1 },

  compliance: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  complianceText: { fontSize: fontSize.caption, lineHeight: lineHeight.footnote, color: colors.textSecondary },
  complianceLink: { color: colors.text, fontWeight: "700" },

  destRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  destChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    flexShrink: 1,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  destChipText: { flexShrink: 1, fontSize: fontSize.footnote, fontWeight: "700", color: colors.brandInk },
  destSub: { fontSize: fontSize.caption, color: colors.textSecondary },
  instructionsToggle: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.sm },
  anonNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: "#EEF0FF",
  },
  anonNoticeText: { fontSize: fontSize.caption, color: "#4347C8", fontWeight: "600", flex: 1 },

  chipRow: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  circleChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: "transparent",
  },
  circleChipText: { fontSize: fontSize.caption, color: colors.textSecondary },

  kindRow: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  kindCard: {
    width: 78,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: "transparent",
    paddingVertical: spacing.sm,
    alignItems: "center",
  },
  kindIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs + 2,
  },
  kindLabel: { fontSize: fontSize.caption, color: colors.textSecondary },

  mediaZone: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  mediaAdd: {
    minHeight: 52,
    flexDirection: "row",
    borderWidth: 1.5,
    borderColor: colors.border,
    borderStyle: "dashed",
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
  },
  mediaAddCam: {
    width: 28,
    height: 28,
    borderRadius: 18,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  mediaAddText: { fontSize: fontSize.caption, fontWeight: "600", color: colors.textTertiary },
  thumbGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  thumb: {
    width: (Dimensions.get("window").width - spacing.lg * 2 - spacing.sm * 2) / 3,
    aspectRatio: 1,
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: colors.skeleton,
  },
  thumbImg: { width: "100%", height: "100%" },
  coverBadge: {
    position: "absolute",
    top: 5,
    left: 5,
    backgroundColor: "rgba(31,163,141,0.92)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  coverBadgeText: { fontSize: 9, fontWeight: "700", color: colors.textInverse },
  thumbDel: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  mediaHint: { marginTop: spacing.xs + 2, fontSize: fontSize.caption, color: colors.textTertiary },

  titleInput: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    fontSize: fontSize.title,
    fontWeight: "700",
    color: colors.text,
    paddingVertical: spacing.xs + 2,
  },
  bodyInput: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    minHeight: 88,
    fontSize: fontSize.body,
    lineHeight: 24,
    color: colors.text,
  },
  counter: {
    textAlign: "right",
    marginHorizontal: spacing.lg,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
    fontVariant: ["tabular-nums"],
  },
  helper: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
    lineHeight: lineHeight.footnote,
  },
  tagsInput: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    fontSize: fontSize.footnote,
    color: colors.text,
    paddingVertical: spacing.xs,
  },
  tagPreviewRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
  tagChip: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  tagChipText: { fontSize: fontSize.caption, fontWeight: "600" },
  settingsSectionLabel: {
    marginTop: spacing.sm,
    fontSize: fontSize.caption,
    fontWeight: "700",
    color: colors.textSecondary,
  },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  sourceInput: {
    marginTop: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
    fontSize: fontSize.footnote,
    color: colors.text,
  },

  extraCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  extraRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  extraLabel: { width: 56, fontSize: fontSize.footnote, color: colors.textSecondary },
  extraInput: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSize.footnote,
    color: colors.text,
  },
  pillWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs + 2 },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: "transparent",
  },
  pillText: { fontSize: fontSize.caption, color: colors.textSecondary },

  settingsRow: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  settingsTitle: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.text },
  settingsDetail: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
  visibilityWrap: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
    gap: spacing.sm,
  },

  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  footerActions: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  ghostBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostText: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.textSecondary },
  primaryBtn: {
    flex: 1.4,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.textInverse },
  footerHint: {
    textAlign: "center",
    marginTop: spacing.sm,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
  },
  });
}
