import { apiRequest } from "@/lib/api-client";

export type UploadedServerMedia = {
  id: string;
  publicUrl: string | null;
  width: number | null;
  height: number | null;
};

function extensionFor(file: File) {
  if (file.type === "image/jpeg") return "jpg";
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  if (file.type === "image/gif") return "gif";
  throw new Error("仅支持 JPEG、PNG、WebP 和 GIF。");
}

const COMPRESS_LONG_EDGE = 2048;
const COMPRESS_TARGET_BYTES = 1.5 * 1024 * 1024;
let webpEncodeSupported: boolean | null = null;

function probeWebpEncode(): Promise<boolean> {
  if (webpEncodeSupported !== null) return Promise.resolve(webpEncodeSupported);
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    canvas.toBlob((blob) => {
      webpEncodeSupported = blob?.type === "image/webp";
      resolve(webpEncodeSupported);
    }, "image/webp", 0.8);
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("图片压缩失败，请重试。"))), type, quality);
  });
}

/**
 * 聊天/上传前的客户端压缩：长边 ≤2048、目标 ≤1.5MB，逐级降质量。
 * 只处理静态图片；GIF 由调用方按产品策略单独提示。压缩失败或压不小则保留原图，
 * 保证任何浏览器下都不会因为压缩而发不出图片。
 */
export async function compressImageForUpload(file: File): Promise<File> {
  if (file.type === "image/gif") return file;
  if (file.size <= 300 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const ratio = Math.min(1, COMPRESS_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * ratio));
    const height = Math.max(1, Math.round(bitmap.height * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const outputType = file.type === "image/jpeg" ? "image/jpeg" : ((await probeWebpEncode()) ? "image/webp" : "image/png");
    let blob = await canvasToBlob(canvas, outputType, 0.85);
    for (const quality of [0.7, 0.55]) {
      if (blob.size <= COMPRESS_TARGET_BYTES) break;
      blob = await canvasToBlob(canvas, outputType, quality);
    }
    if (blob.size >= file.size) return file;
    const extension = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png";
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + "." + extension, { type: blob.type });
  } catch {
    return file;
  }
}

async function dimensions(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const value = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return value;
  } catch {
    return {};
  }
}

export async function uploadServerImage(
  file: File,
  purpose:
    | "post"
    | "comment"
    | "message"
    | "avatar"
    | "cover"
    | "verification"
    | "circle-avatar",
  options: { assertCurrent?: () => void; expectedAccountId?: string } = {},
) {
  const bound = options.expectedAccountId !== undefined;
  if (bound && (purpose !== "comment" || !options.expectedAccountId)) {
    throw new Error("无法确认评论图片所属账号。");
  }
  const endpoint = bound ? "/api/media/comment-bound" : "/api/media";
  const headers = bound ? { "x-gwtxq-expected-account": options.expectedAccountId! } : undefined;
  options.assertCurrent?.();
  const prepared = await apiRequest<{ mediaId: string; uploadUrl: string }>(
    `${endpoint}/upload-url`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        mimeType: file.type,
        byteSize: file.size,
        purpose,
        extension: extensionFor(file),
      }),
    },
  );
  options.assertCurrent?.();
  try {
    let uploaded: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      options.assertCurrent?.();
      try {
        uploaded = await fetch(prepared.uploadUrl, {
          method: "PUT",
          headers: { "content-type": file.type },
          body: file,
        });
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        throw new Error("图片上传连接中断，请检查网络后重试。");
      }
      options.assertCurrent?.();
      if (uploaded.ok) break;
    }
    if (!uploaded?.ok) throw new Error("图片上传失败，请重试。");
    const size = await dimensions(file);
    options.assertCurrent?.();
    const completed = await apiRequest<UploadedServerMedia>(`${endpoint}/complete`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        mediaId: prepared.mediaId,
        ...size,
      }),
    });
    options.assertCurrent?.();
    return completed;
  } catch (error) {
    try {
      // Cleanup must stay with the upload's account, just like completion.
      options.assertCurrent?.();
      await apiRequest(`${endpoint}/delete`, {
        method: "POST",
        headers,
        body: JSON.stringify({ mediaId: prepared.mediaId }),
      });
      options.assertCurrent?.();
    } catch {
      // Preserve the upload failure if cleanup or the caller's scope expired.
    }
    throw error;
  }
}
