import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as ImagePicker from "expo-image-picker";

import { commentsApi, mediaApi } from "@/api/endpoints";
import { ApiError } from "@/api/envelope";
import type { PostCommentViewModel } from "@/api/types";
import { useAuth } from "@/auth/auth-context";
import { useSessionOperation } from "@/auth/use-session-operation";
import { useCreateComment } from "@/hooks/queries";
import { draftReply, replyView, useCommentDraft } from "@/hooks/use-comment-draft";
import { newRequestId } from "@/lib/request-id";
import { copyDraftImage, discardDraftImage, draftImageUri, restoreDraftImage, retainDraftImage } from "@/lib/comment-draft-image";

type CommentImage = {
  uri: string;
  file: string;
  mimeType: string;
  extension: "jpg" | "png" | "webp" | "gif";
  width: number;
  height: number;
};
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } as const;

/** Keep a comment intent with the account and post that created it. */
export function useCommentComposer(postId: string, disabled: boolean) {
  const { session } = useAuth();
  const operation = useSessionOperation(postId);
  const mutation = useCreateComment(postId);
  const saved = useCommentDraft(postId);
  const draft = saved.snapshot.value.text;
  const replyTo = replyView(saved.snapshot.value.reply, postId);
  const selectedReply = useRef(false);
  const [imageState, setImage] = useState<CommentImage | null>(null);
  const [imageRestoreFailed, setImageRestoreFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const revision = useRef({ draft: 0, reply: 0, image: 0 });
  const submitting = useRef<object | null>(null);
  const picker = useRef<object | null>(null);
  const imageRemoval = useRef(0);
  const readyMedia = useRef(new WeakMap<CommentImage, string>());
  // One submission identifier per intent: a retry after an unconfirmed send
  // reuses it so the server can replay instead of duplicating the comment.
  const submissionAttempt = useRef<{ fingerprint: string; key: string } | null>(null);

  useLayoutEffect(() => {
    revision.current = { draft: 0, reply: 0, image: 0 };
    submitting.current = null;
    picker.current = null;
    selectedReply.current = false;
    setImage(null);
    setImageRestoreFailed(false);
    setPending(false);
    setPicking(false);
    setError(null);
    readyMedia.current = new WeakMap();
    submissionAttempt.current = null;
    mutation.reset();
  }, [operation, mutation.reset]);

  const storedImage = saved.snapshot.value.image;
  const image = imageState && storedImage && imageState.file === storedImage.file ? imageState : null;
  useEffect(() => {
    if (!storedImage || image) return;
    let active = true;
    const imageVersion = revision.current.image;
    setImageRestoreFailed(false);
    void restoreDraftImage(storedImage).then(uri => {
      if (active && operation.isCurrent() && imageVersion === revision.current.image) setImage({ ...storedImage, uri });
    }).catch(() => {
      if (active && operation.isCurrent() && imageVersion === revision.current.image) setImageRestoreFailed(true);
    });
    return () => { active = false; };
  }, [storedImage, image, operation]);

  const onDraftChange = useCallback((value: string) => {
    if (!operation.isCurrent()) return;
    revision.current.draft++;
    setError(null);
    saved.update({ text: value });
  }, [operation, saved]);
  const onReplyChange = useCallback((value: PostCommentViewModel | null) => {
    if (!operation.isCurrent()) return;
    revision.current.reply++;
    selectedReply.current = true;
    setError(null);
    saved.update({ reply: draftReply(value) });
  }, [operation, saved]);

  const removeImage = useCallback(() => {
    if (!operation.isCurrent()) return;
    revision.current.image++;
    imageRemoval.current++;
    setImage(null);
    setImageRestoreFailed(false);
    saved.update({ imageSelected: false, image: null });
  }, [operation, saved]);

  const pickImage = useCallback(async (source: "library" | "camera") => {
    if (disabled || picker.current || !operation.isCurrent()) return;
    const attempt = {};
    const removalRevision = imageRemoval.current;
    picker.current = attempt;
    setPicking(true);
    setError(null);
    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        operation.check();
        if (!permission.granted) {
          throw new Error(permission.canAskAgain
            ? "需要相机权限才能拍摄评论图片，请允许后重试。"
            : "相机权限已关闭，请在系统设置中允许后重试。");
        }
      }
      operation.check();
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsMultipleSelection: false, quality: 0.85, exif: false };
      // SDK 52's system photo picker does not need broad album access.
      const result = await (source === "camera" ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
      operation.check();
      // Explicit removal cancels a pending selection; clearing a saved image
      // must still allow the picker opened for the next comment to finish.
      if (result.canceled || imageRemoval.current !== removalRevision) return;
      const asset = result.assets[0];
      if (!asset?.uri) throw new Error("未能读取所选图片，请重新选择。");
      const suffix = (asset.fileName ?? asset.uri).split(/[?#]/)[0].split(".").pop()?.toLowerCase();
      const inferred = suffix === "jpg" || suffix === "jpeg" ? "image/jpeg" : suffix ? `image/${suffix}` : "";
      const mimeType = asset.mimeType || inferred;
      if (!(mimeType in extensions)) throw new Error("评论图片仅支持 JPG、PNG、WebP 或 GIF 格式。");
      if (asset.fileSize !== undefined && (asset.fileSize <= 0 || asset.fileSize > MAX_IMAGE_BYTES)) throw new Error("评论图片大小须大于 0 且不超过 10MB。");
      const metadata = { mimeType, extension: extensions[mimeType as keyof typeof extensions], width: asset.width, height: asset.height };
      const copied = await copyDraftImage(asset.uri, metadata);
      if (!operation.isCurrent() || imageRemoval.current !== removalRevision) {
        await discardDraftImage(copied).catch(() => undefined);
        return;
      }
      revision.current.image++;
      setImage({ uri: draftImageUri(copied), ...metadata, file: copied.file });
      setImageRestoreFailed(false);
      saved.update({ imageSelected: true, image: copied });
    } catch (cause) {
      if (operation.isCurrent()) setError(cause instanceof Error ? `图片选择失败：${cause.message}` : "图片选择失败，请重试。");
    } finally {
      if (picker.current === attempt) {
        picker.current = null;
        if (operation.isCurrent()) setPicking(false);
      }
    }
  }, [disabled, operation, saved]);

  const submit = useCallback(async () => {
    const body = draft.trim();
    if (!operation.isCurrent()) return false;
    if (!saved.snapshot.hydrated) { setError("正在恢复评论草稿，请稍后再发送。"); return false; }
    // A failed write can be retried safely before sending. Read and ACK
    // failures remain blocked: the former could overwrite an unseen draft,
    // while the latter may already have produced a server-side comment.
    if (saved.snapshot.error && !saved.canRetryWrite) { setError(saved.snapshot.error); return false; }
    if (saved.snapshot.value.image && !image && !imageRestoreFailed) { setError("正在恢复评论图片，请稍后再发送。"); return false; }
    if (saved.snapshot.value.imageSelected && !image) {
      saved.update({ imageSelected: false, image: null });
      setError("图片未恢复，已移除；如需图片请重新选择。再次点击发送将只发送文字。");
      return false;
    }
    if ((!body && !image) || disabled || picking || submitting.current || mutation.isPending || !operation.isCurrent()) return false;
    const attempt = {};
    const submittedRevision = { ...revision.current };
    const savedRevision = saved.snapshot.revision;
    submitting.current = attempt;
    setPending(true);
    setError(null);
    let sendingComment = false;
    let savingDraft = true;
    const releaseImage = retainDraftImage(saved.snapshot.value.image);
    try {
      await saved.flush();
      savingDraft = false;
      operation.check();
      if (replyTo && !selectedReply.current) {
        const rows = await commentsApi.list(postId);
        operation.check();
        const find = (items: PostCommentViewModel[]): boolean => items.some(item => (item.id === replyTo.id && !item.deleted) || (item.replies ? find(item.replies) : false));
        if (!find(rows)) throw new Error("回复目标已不可用，请取消回复或重新选择；文字和图片仍保留。");
      }
      let mediaId = image ? readyMedia.current.get(image) : undefined;
      if (image && !mediaId) {
        const response = await fetch(image.uri);
        operation.check();
        if (!response.ok) throw new Error("评论图片读取失败，请重新选择。");
        const bytes = await response.arrayBuffer();
        operation.check();
        if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("评论图片大小须大于 0 且不超过 10MB。");
        const ticket = await mediaApi.requestUpload({ mimeType: image.mimeType, byteSize: bytes.byteLength, purpose: "comment", extension: image.extension });
        operation.check();
        await mediaApi.uploadBinary(ticket, bytes, image.mimeType);
        operation.check();
        const completed = await mediaApi.complete({ mediaId: ticket.mediaId ?? ticket.key, width: image.width || undefined, height: image.height || undefined });
        operation.check();
        if (completed.status !== "ready" || !completed.id) throw new Error("评论图片尚未通过扫描或处理失败，请重新选择或稍后重试。");
        mediaId = completed.id;
        // A failed comment save may explicitly retry this same ready asset.
        readyMedia.current.set(image, mediaId);
      }
      operation.check();
      sendingComment = true;
      const expectedAccountId = session?.user.id;
      if (!expectedAccountId) throw new Error("登录状态已失效，请返回原账号后再处理这条评论。");
      const fingerprint = JSON.stringify([body, replyTo?.id ?? null, mediaId ?? null]);
      if (submissionAttempt.current?.fingerprint !== fingerprint) submissionAttempt.current = { fingerprint, key: newRequestId() };
      await mutation.mutateAsync({
        body,
        ...(mediaId ? { mediaId } : {}),
        parentId: replyTo ? replyTo.parentId ?? replyTo.id : null,
        replyToCommentId: replyTo?.id ?? null,
        idempotencyKey: submissionAttempt.current.key,
        expectedAccountId,
        assertSession: operation.check,
      });
      // The server accepted this intent; a later identical comment is new work.
      submissionAttempt.current = null;
      // The server confirmed this exact account/post submission even if its
      // screen has since retired. ACK only the captured record version.
      if (operation.isCurrent() && image) readyMedia.current.delete(image);
      let cleared = false;
      try { cleared = await saved.acknowledge(savedRevision); }
      catch {
        if (operation.isCurrent()) setError("评论已发送，但本地草稿清理失败；请先检查评论列表，避免重复发送。");
        return true;
      }
      if (!operation.isCurrent()) return true;
      if (cleared && revision.current.draft === submittedRevision.draft && revision.current.reply === submittedRevision.reply && revision.current.image === submittedRevision.image) {
        revision.current.draft++;
        revision.current.reply++;
        revision.current.image++;
        setImage(null);
      }
      return true;
    } catch (error) {
      if (operation.isCurrent()) {
        const message = savingDraft ? "评论草稿保存失败，请保持页面打开；存储恢复后点击发送会重试保存。" : error instanceof Error ? error.message : "评论发送失败。";
        const definiteRejection = error instanceof ApiError && error.status >= 400 && error.status < 500;
        setError(sendingComment && !definiteRejection ? `${message} 发送结果未确认，请先检查评论列表，避免重复发送。` : message);
        throw error;
      }
      return false;
    } finally {
      releaseImage();
      // An old account's completion cannot unlock a newer submission.
      if (submitting.current === attempt) {
        submitting.current = null;
        if (operation.isCurrent()) setPending(false);
      }
    }
  }, [disabled, draft, image, imageRestoreFailed, mutation, operation, picking, replyTo, saved, postId, session?.user.id]);

  const retryDraftRecovery = useCallback(async () => {
    if (!operation.isCurrent()) return;
    setError(null);
    try { await saved.retryRecovery(); } catch { /* The stored error remains visible. */ }
  }, [operation, saved]);

  return { draft, replyTo, image, needsDraftRecovery: saved.needsRecovery, recoveringDraft: saved.snapshot.recovering, retryDraftRecovery, onDraftChange, onReplyChange, pickImage, removeImage, submit, pending, picking, error: error ?? saved.snapshot.error ?? (saved.snapshot.value.imageSelected && !image ? storedImage && !imageRestoreFailed ? "正在恢复评论图片。" : "评论图片未保存，请重新选择。" : null), mutation };
}
