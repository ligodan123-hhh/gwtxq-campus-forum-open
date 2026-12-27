import { useEffect, useMemo, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/auth/auth-context";
import type { PostCommentViewModel } from "@/api/types";
import { commentDraftKeyPrefix, discardDraftImage, ensureDraftImageStartupCleanup, type DraftImage } from "@/lib/comment-draft-image";

type Reply = { id: string; parentId: string | null; name: string };
type Value = { text: string; reply: Reply | null; imageSelected: boolean; image: DraftImage | null };
type Snapshot = { value: Value; revision: number; error: string | null; hydrated: boolean; recovering: boolean };
type RecordState = { key: string; snapshot: Snapshot; listeners: Set<() => void>; ready: Promise<void>; writes: Promise<void>; readFailed: boolean; writeFailed: boolean; dirty: Set<keyof Value>; retrying: Promise<void> | null; autoAttempts: number; storedImage: DraftImage | null; retiredImages: Map<string, DraftImage> };
const empty = (): Value => ({ text: "", reply: null, imageSelected: false, image: null });
const idle: Snapshot = { value: empty(), revision: 0, error: null, hydrated: true, recovering: false };
const records = new Map<string, RecordState>();
const emit = (record: RecordState) => { for (const listener of record.listeners) listener(); };
function parse(raw: string | null): Value {
  if (!raw) return empty();
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object") throw new Error("invalid draft");
  const item = data as Partial<Value>;
  if (typeof item.text !== "string" || typeof item.imageSelected !== "boolean") throw new Error("invalid draft");
  const reply = item.reply;
  if (reply !== null && (!reply || typeof reply.id !== "string" || (reply.parentId !== null && typeof reply.parentId !== "string") || typeof reply.name !== "string")) throw new Error("invalid reply");
  const image = item.image;
  const validImage = image && typeof image.file === "string" && /^image-[a-z0-9-]+\.(jpg|png|webp|gif)$/.test(image.file) && ["jpg", "png", "webp", "gif"].includes(image.extension) && image.file.endsWith(`.${image.extension}`) && typeof image.mimeType === "string" && typeof image.width === "number" && typeof image.height === "number" ? image : null;
  return { text: item.text, reply: reply ?? null, imageSelected: item.imageSelected, image: validImage };
}
function getRecord(key: string): RecordState {
  let record = records.get(key);
  if (record) return record;
  record = { key, snapshot: { value: empty(), revision: 0, error: null, hydrated: false, recovering: false }, listeners: new Set(), ready: Promise.resolve(), writes: Promise.resolve(), readFailed: false, writeFailed: false, dirty: new Set(), retrying: null, autoAttempts: 0, storedImage: null, retiredImages: new Map() };
  const target = record;
  records.set(key, target);
  target.ready = ensureDraftImageStartupCleanup().then(() => AsyncStorage.getItem(key)).then(raw => {
    const value = parse(raw);
    target.storedImage = value.image;
    const current = target.snapshot.value;
    target.snapshot = { ...target.snapshot, value: {
      text: target.dirty.has("text") ? current.text : value.text,
      reply: target.dirty.has("reply") ? current.reply : value.reply,
      imageSelected: target.dirty.has("imageSelected") ? current.imageSelected : value.imageSelected,
      image: target.dirty.has("image") ? current.image : value.image,
    }, hydrated: true };
    emit(target);
  }).catch(() => {
    target.readFailed = true;
    target.snapshot = { ...target.snapshot, hydrated: true, error: "评论草稿读取失败，本次修改尚未保存，请稍后重试。" };
    emit(target);
  });
  return target;
}
function retryRead(record: RecordState): Promise<void> {
  if (!record.readFailed) return Promise.resolve();
  if (record.retrying) return record.retrying;
  record.snapshot = { ...record.snapshot, recovering: true };
  emit(record);
  const retry = AsyncStorage.getItem(record.key).then(raw => {
    const stored = parse(raw);
    record.storedImage = stored.image;
    const current = record.snapshot.value;
    record.readFailed = false;
    record.snapshot = { ...record.snapshot, error: null, value: {
      text: record.dirty.has("text") ? current.text : stored.text,
      reply: record.dirty.has("reply") ? current.reply : stored.reply,
      imageSelected: record.dirty.has("imageSelected") ? current.imageSelected : stored.imageSelected,
      image: record.dirty.has("image") ? current.image : stored.image,
    } };
    emit(record);
    if (record.dirty.size) void persist(record).catch(() => undefined);
  }).catch(error => {
    record.snapshot = { ...record.snapshot, error: "评论草稿读取失败，请点击重试；本次修改尚未保存。" };
    emit(record);
    throw error;
  }).finally(() => { record.retrying = null; record.snapshot = { ...record.snapshot, recovering: false }; emit(record); });
  record.retrying = retry;
  return retry;
}
function persist(record: RecordState): Promise<void> {
  const write = record.writes.then(async () => {
    await record.ready;
    if (record.readFailed) await retryRead(record);
    const value = record.snapshot.value;
    if (value.text || value.reply || value.imageSelected) await AsyncStorage.setItem(record.key, JSON.stringify(value));
    else await AsyncStorage.removeItem(record.key);
    const oldImage = record.storedImage;
    record.storedImage = value.image;
    if (oldImage && oldImage.file !== value.image?.file) record.retiredImages.set(oldImage.file, oldImage);
    for (const [name, image] of record.retiredImages) {
      if (name === value.image?.file || name === record.snapshot.value.image?.file) continue;
      try { await discardDraftImage(image); record.retiredImages.delete(name); } catch { /* Retry on a future successful save. */ }
    }
    record.writeFailed = false;
    if (record.snapshot.error) { record.snapshot = { ...record.snapshot, error: null }; emit(record); }
  });
  record.writes = write.catch(() => {
    record.writeFailed = !record.readFailed;
    record.snapshot = { ...record.snapshot, error: record.readFailed ? "评论草稿读取失败，请点击重试；本次修改尚未保存。" : "评论草稿保存失败，请保持页面打开；存储恢复后点击发送会重试保存。" };
    emit(record);
  });
  return write;
}
export function useCommentDraft(postId: string) {
  const { session } = useAuth();
  const key = session?.user.id ? `${commentDraftKeyPrefix}${encodeURIComponent(JSON.stringify([session.user.id, postId]))}` : null;
  const record = useMemo(() => key ? getRecord(key) : null, [key]);
  const snapshot = useSyncExternalStore(
    useMemo(() => (listener: () => void) => { record?.listeners.add(listener); return () => { record?.listeners.delete(listener); }; }, [record]),
    () => record?.snapshot ?? idle,
    () => record?.snapshot ?? idle,
  );
  useEffect(() => {
    if (!record || !record.readFailed) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const delays = [500, 1000, 2000];
    const schedule = () => {
      if (!active || !record.readFailed || record.autoAttempts >= delays.length) return;
      timer = setTimeout(() => {
        if (!record.retrying) record.autoAttempts++;
        void retryRead(record).catch(() => undefined).finally(schedule);
      }, delays[record.autoAttempts]);
    };
    schedule();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [record, snapshot.hydrated]);
  const update = (patch: Partial<Value>) => {
    if (!record) return;
    const previousImage = record.snapshot.value.image;
    if ("image" in patch && previousImage && patch.image?.file !== previousImage.file) record.retiredImages.set(previousImage.file, previousImage);
    for (const key of Object.keys(patch) as Array<keyof Value>) record.dirty.add(key);
    record.snapshot = { ...record.snapshot, value: { ...record.snapshot.value, ...patch }, revision: record.snapshot.revision + 1 };
    emit(record);
    void persist(record).catch(() => undefined);
  };
  const acknowledge = async (revision: number) => {
    if (!record) return false;
    // Keep the original in memory until its removal completes. Edits made
    // during that write inherit the full text/reply/image intent and queue a
    // later write; neither an old ACK nor its completion may erase them.
    const write = record.writes.then(async () => {
      await record.ready;
      if (record.readFailed) await retryRead(record);
      if (record.snapshot.revision !== revision) return false;
      await AsyncStorage.removeItem(record.key);
      if (record.snapshot.revision !== revision) return false;
      const oldImage = record.storedImage;
      record.storedImage = null;
      record.snapshot = { ...record.snapshot, value: empty(), revision: record.snapshot.revision + 1 };
      emit(record);
      if (oldImage) await discardDraftImage(oldImage).catch(() => undefined);
      return true;
    });
    record.writes = write.then(() => undefined, () => {
      record.writeFailed = false;
      record.snapshot = { ...record.snapshot, error: "评论已发送，但本地草稿清理失败；请先检查评论列表，避免重复发送。" };
      emit(record);
    });
    return write;
  };
  return { snapshot, update, acknowledge, needsRecovery: Boolean(record?.readFailed), canRetryWrite: Boolean(record?.writeFailed && !record.readFailed), retryRecovery: () => record ? retryRead(record) : Promise.resolve(), flush: () => record ? persist(record) : Promise.reject(new Error("请登录后保存草稿。")) };
}
export function draftReply(value: PostCommentViewModel | null): Reply | null {
  return value ? { id: value.id, parentId: value.parentId ?? null, name: value.author?.name ?? "同学" } : null;
}
export function replyView(reply: Reply | null, postId: string): PostCommentViewModel | null {
  if (!reply) return null;
  return { id: reply.id, postId, parentId: reply.parentId, body: "", createdAt: "", likeCount: 0, liked: false,
    author: { id: "", name: reply.name, initials: "", profileHref: "", anonymous: false, identityStatus: "unverified", verified: false, limited: false, following: false } };
}
