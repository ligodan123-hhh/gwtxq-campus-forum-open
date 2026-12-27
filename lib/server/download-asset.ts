import { ApiError } from "@/lib/server/api-response";
import {
  headPublicDownloadObject,
  readPublicDownloadObject,
} from "@/lib/server/r2";
import type { DownloadAssetMetadata } from "@/lib/download-metadata";

/**
 * 安装包托管在 R2 的 public/downloads/ 下，由 /api/download/apk 回源转发，
 * 这样重新部署（replace release 目录）不会丢掉安装包，也不必把 100MB 放进 Git
 * 或 public/。没有配置 R2 的本地/测试环境继续走 public/download 静态文件。
 */
export const DOWNLOAD_APK_OBJECT_KEY = "public/downloads/gwtxq-app-latest.apk";
export const DOWNLOAD_APK_ROUTE_PATH = "/api/download/apk";
export const DOWNLOAD_APK_FILENAME = "gwtxq-campus-latest.apk";
export const DOWNLOAD_APK_CONTENT_TYPE = "application/vnd.android.package-archive";

/**
 * 主下载包只带 arm64-v8a（覆盖几乎所有在售安卓机，包体约一半）。
 * 32 位老机型与 x86 模拟器走通用包，体积大但只在需要时下载。
 */
export const DOWNLOAD_APK_DEFAULT_ABI = "arm64-v8a";
export const DOWNLOAD_APK_UNIVERSAL_OBJECT_KEY = "public/downloads/gwtxq-app-universal.apk";
export const DOWNLOAD_APK_UNIVERSAL_FILENAME = "gwtxq-campus-universal.apk";
export const DOWNLOAD_APK_UNIVERSAL_ROUTE_PATH = "/api/download/apk?variant=universal";

export function isDownloadObjectKey(objectKey: string) {
  return (
    objectKey.startsWith("public/downloads/") &&
    !objectKey.includes("..") &&
    !objectKey.includes("\\")
  );
}

/** 只有 R2 里真的存在安装包时才把下载入口切到代理路由。 */
export async function readRemoteDownloadMetadata(
  objectKey: string = DOWNLOAD_APK_OBJECT_KEY,
  fileName: string = DOWNLOAD_APK_FILENAME,
): Promise<DownloadAssetMetadata> {
  const missing: DownloadAssetMetadata = {
    fileName,
    exists: false,
    bytes: null,
    updatedAt: null,
    sha256: null,
    version: null,
    versionCode: null,
  };
  if (!isDownloadObjectKey(objectKey)) return missing;
  try {
    const head = await headPublicDownloadObject(objectKey);
    const bytes = typeof head.ContentLength === "number" ? head.ContentLength : null;
    const updatedAt = head.LastModified instanceof Date
      ? head.LastModified.toISOString().slice(0, 10)
      : null;
    // S3 头里的自定义元数据键名会被统一转小写，这里两种写法都接。
    const metadata = (head.Metadata ?? {}) as Record<string, string | undefined>;
    const sha256 = (metadata.sha256 ?? metadata["sha256"] ?? "").trim().toLowerCase() || null;
    const version = (metadata.version ?? "").trim() || null;
    const rawCode = Number(metadata.versioncode ?? metadata.versionCode);
    const versionCode = Number.isInteger(rawCode) && rawCode > 0 ? rawCode : null;
    return {
      fileName,
      exists: bytes !== null && bytes > 0,
      bytes,
      updatedAt,
      sha256,
      version,
      versionCode,
    };
  } catch {
    return missing;
  }
}

export async function openRemoteDownload(
  objectKey: string,
  range?: string | null,
) {
  if (!isDownloadObjectKey(objectKey)) {
    throw new ApiError(404, "not_found", "安装包不存在。");
  }
  const normalizedRange = range && /^bytes=\d*-\d*$/.test(range.split(",")[0].trim())
    ? range.split(",")[0].trim()
    : null;
  return readPublicDownloadObject(objectKey, normalizedRange);
}