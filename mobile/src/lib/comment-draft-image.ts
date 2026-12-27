import * as FileSystem from "expo-file-system/legacy";

export type DraftImage = {
  file: string;
  mimeType: string;
  extension: "jpg" | "png" | "webp" | "gif";
  width: number;
  height: number;
};

const directory = () => {
  if (!FileSystem.documentDirectory) throw new Error("无法使用本地草稿存储。");
  return `${FileSystem.documentDirectory}campus-comment-drafts/`;
};
const safeName = /^image-[a-z0-9-]+\.(jpg|png|webp|gif)$/;
export const commentDraftKeyPrefix = "campus.comment-draft.v1.";
let sequence = 0;

// Deliberately retain files until copy, index writes and deletion can be
// synchronized across JS runtimes. A process-local scan can delete another
// runtime's just-copied image before its draft index has been written.
// This is a temporary data-preservation measure; it does not close the
// storage/privacy cleanup requirement.
export async function ensureDraftImageStartupCleanup(): Promise<void> {}

export function draftImageUri(image: DraftImage): string {
  if (!safeName.test(image.file) || !image.file.endsWith(`.${image.extension}`)) throw new Error("无效的图片草稿。");
  return directory() + image.file;
}

export async function copyDraftImage(source: string, image: Omit<DraftImage, "file">): Promise<DraftImage> {
  await ensureDraftImageStartupCleanup();
  const dir = directory();
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const file = `image-${Date.now().toString(36)}-${(sequence++).toString(36)}-${Math.random().toString(36).slice(2)}.${image.extension}`;
  const draft = { ...image, file };
  const uri = draftImageUri(draft);
  await FileSystem.copyAsync({ from: source, to: uri });
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists || info.isDirectory || info.size <= 0 || info.size > 10 * 1024 * 1024) throw new Error("图片大小须大于 0 且不超过 10MB。");
  return draft;
}

export async function restoreDraftImage(image: DraftImage): Promise<string> {
  await ensureDraftImageStartupCleanup();
  const uri = draftImageUri(image);
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists || info.isDirectory || info.size <= 0 || info.size > 10 * 1024 * 1024) throw new Error("评论图片无法恢复，请重新选择。");
  return uri;
}

export async function discardDraftImage(image: DraftImage | null) {
  if (!image) return;
  // Validate the reference but retain the file until cross-runtime cleanup is safe.
  draftImageUri(image);
}

export function retainDraftImage(image: DraftImage | null): () => void {
  if (image) draftImageUri(image);
  return () => {};
}
