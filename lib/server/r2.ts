import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";

import { ApiError } from "@/lib/server/api-response";
import { captureProductionEvent } from "@/lib/server/monitoring";
import {
  mediaVariantObjectKey,
  publicMediaVariantSpecs,
  type PublicMediaVariant,
} from "@/lib/media-variants";

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export type StorageObjectClass =
  | "public_ugc"
  | "private_verification"
  | "quarantine";

export function storageObjectPrefix(input: {
  objectClass: StorageObjectClass;
  ownerId: string;
  purpose: string;
}) {
  if (input.objectClass === "private_verification") {
    return `private/verification/${input.ownerId}`;
  }
  if (input.objectClass === "quarantine") {
    return `quarantine/${input.ownerId}/${input.purpose}`;
  }
  return `public/ugc/${input.purpose}/${input.ownerId}`;
}

export function assertStorageObjectBoundary(objectKey: string, objectClass: StorageObjectClass) {
  const valid =
    objectClass === "private_verification"
      ? objectKey.startsWith("private/verification/")
      : objectClass === "quarantine"
        ? objectKey.startsWith("quarantine/")
        : objectKey.startsWith("public/ugc/");
  if (!valid || objectKey.includes("..") || objectKey.includes("\\")) {
    throw new ApiError(400, "invalid_object_key", "存储对象路径不符合安全边界。" );
  }
}

function config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  const endpoint =
    process.env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !endpoint)
    throw new ApiError(503, "media_unavailable", "图片存储尚未配置。");
  return { accountId, accessKeyId, secretAccessKey, bucket, endpoint };
}

type ClientOptions = { requestChecksumCalculation?: "WHEN_REQUIRED" };
type CachedClient = {
  value: ReturnType<typeof config>;
  s3: S3Client;
  active: number;
  retired: boolean;
};
const cachedClients = new Map<"default" | "WHEN_REQUIRED", CachedClient>();
let cachedConfiguration: string | undefined;

function retireClients() {
  for (const entry of cachedClients.values()) {
    entry.retired = true;
    if (entry.active === 0) entry.s3.destroy();
  }
  cachedClients.clear();
  cachedConfiguration = undefined;
}

function client(options: ClientOptions = {}) {
  let value: ReturnType<typeof config>;
  try {
    value = config();
  } catch (error) {
    retireClients();
    throw error;
  }
  // Validate on every call; cached credentials must never bypass missing config.
  const configuration = JSON.stringify(value);
  if (configuration !== cachedConfiguration) {
    retireClients();
    cachedConfiguration = configuration;
  }
  const mode = options.requestChecksumCalculation ?? "default";
  let entry = cachedClients.get(mode);
  if (!entry) {
    entry = {
      value, active: 0, retired: false,
      s3: new S3Client({
        region: "auto",
        endpoint: value.endpoint,
        credentials: {
          accessKeyId: value.accessKeyId,
          secretAccessKey: value.secretAccessKey,
        },
        ...options,
      }),
    };
    cachedClients.set(mode, entry);
  }
  return entry;
}

async function withClient<T>(
  operation: (context: Pick<CachedClient, "value" | "s3">) => Promise<T>,
  options: ClientOptions = {},
): Promise<T> {
  const entry = client(options);
  entry.active++;
  let body: Readable | undefined;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    body?.off("end", release);
    body?.off("close", release);
    body?.off("error", release);
    entry.active--;
    if (entry.retired && entry.active === 0) entry.s3.destroy();
  };
  try {
    const result = await operation(entry);
    // GetObject resolves before its response body is consumed. Keep a retired
    // transport alive until the caller finishes or cancels the actual stream.
    if (result && typeof result === "object" && "Body" in result && result.Body instanceof Readable) {
      body = result.Body;
      body.once("end", release);
      body.once("close", release);
      body.once("error", release);
      if (body.readableEnded || body.destroyed) release();
    }
    return result;
  } finally {
    if (!body) release();
  }
}

export function assertImage(mimeType: string, byteSize: number) {
  if (!ALLOWED_MIME.has(mimeType))
    throw new ApiError(
      400,
      "invalid_media_type",
      "仅支持 JPEG、PNG、WebP 和 GIF。",
    );
  if (byteSize <= 0 || byteSize > MAX_IMAGE_BYTES)
    throw new ApiError(400, "media_too_large", "单张图片不能超过 10MB。");
}

export async function createUploadUrl(objectKey: string, mimeType: string) {
  assertStorageObjectBoundary(
    objectKey,
    objectKey.startsWith("quarantine/")
      ? "quarantine"
      : objectKey.startsWith("private/verification/")
        ? "private_verification"
        : "public_ugc",
  );
  // The body arrives later from the browser/native client or scanner. The SDK
  // must not sign the CRC32 of an empty body as the future upload's checksum.
  return withClient(
    ({ value, s3 }) => getSignedUrl(
      s3,
      new PutObjectCommand({
        Bucket: value.bucket,
        Key: objectKey,
        ContentType: mimeType,
      }),
      { expiresIn: 300 },
    ),
    { requestChecksumCalculation: "WHEN_REQUIRED" },
  );
}

export async function createDerivativeUploadTargets(input: {
  sourceObjectKey: string;
  purpose: string;
}) {
  assertStorageObjectBoundary(input.sourceObjectKey, "public_ugc");
  return Promise.all(
    publicMediaVariantSpecs(input.purpose).map(async (spec) => ({
      name: spec.name,
      objectKey: mediaVariantObjectKey(input.sourceObjectKey, spec.name),
      uploadUrl: await createUploadUrl(
        mediaVariantObjectKey(input.sourceObjectKey, spec.name),
        "image/webp",
      ),
    })),
  );
}

export function finalObjectKey(input: {
  quarantineKey: string;
  ownerId: string;
  purpose: string;
}) {
  const expectedPrefix = `quarantine/${input.ownerId}/${input.purpose}/`;
  if (!input.quarantineKey.startsWith(expectedPrefix)) {
    throw new ApiError(400, "invalid_object_key", "隔离区对象路径不符合安全边界。");
  }
  const fileName = input.quarantineKey.slice(expectedPrefix.length);
  const validGeneratedPath = /^(?:\d{4}\/\d{2}\/)?[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpe?g|png|webp|gif)$/i.test(fileName);
  if (!validGeneratedPath || fileName.includes("\\") || fileName.includes("..")) {
    throw new ApiError(400, "invalid_object_key", "隔离区对象名称无效。");
  }
  const prefix = storageObjectPrefix({
    objectClass:
      input.purpose === "verification"
        ? "private_verification"
        : "public_ugc",
    ownerId: input.ownerId,
    purpose: input.purpose,
  });
  return `${prefix}/${fileName}`;
}

function copySource(bucket: string, objectKey: string) {
  return `${bucket}/${objectKey.split("/").map(encodeURIComponent).join("/")}`;
}

export async function promoteQuarantinedObject(input: {
  sourceKey: string;
  destinationKey: string;
  mimeType: string;
}) {
  assertStorageObjectBoundary(input.sourceKey, "quarantine");
  assertStorageObjectBoundary(
    input.destinationKey,
    input.destinationKey.startsWith("private/verification/")
      ? "private_verification"
      : "public_ugc",
  );
  return withClient(async ({ value, s3 }) => {
    await s3.send(
      new CopyObjectCommand({
        Bucket: value.bucket,
        CopySource: copySource(value.bucket, input.sourceKey),
        Key: input.destinationKey,
        ContentType: input.mimeType,
        MetadataDirective: "REPLACE",
      }),
    );
    await s3.send(
      new HeadObjectCommand({ Bucket: value.bucket, Key: input.destinationKey }),
    );
    // Keep the source until publication and cleanup are durably coordinated.
    // A process can stop after this copy and before the asset row is updated.
  });
}

async function createSignedReadUrl(objectKey: string) {
  return withClient(({ value, s3 }) => getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: value.bucket, Key: objectKey }),
    { expiresIn: 300 },
  ));
}

export async function createScannerReadUrl(objectKey: string) {
  if (!objectKey.startsWith("quarantine/")) {
    throw new ApiError(403, "scanner_read_forbidden", "扫描器只能读取隔离区对象。");
  }
  return createSignedReadUrl(objectKey);
}

export async function createPrivateReadUrl(objectKey: string) {
  if (!objectKey.startsWith("private/verification/") && process.env.APP_ENV === "production") {
    throw new ApiError(403, "private_read_forbidden", "该对象不属于私有材料边界。" );
  }
  return createSignedReadUrl(objectKey);
}

/**
 * 安装包走对象存储直链：97 MB 的包如果经源站转发，几个人同时下载就会把
 * 25 Mbps 上行打满；这里签一个短时直链让浏览器/手机直接从 R2 取，源站只
 * 承担一次 302。只允许 `public/downloads/` 前缀，避免把私有对象签出去。
 */
export async function createPublicDownloadUrl(objectKey: string, expiresIn = 600) {
  if (!objectKey.startsWith("public/downloads/")) {
    throw new ApiError(403, "public_download_forbidden", "该对象不属于公开下载边界。");
  }
  return withClient(({ value, s3 }) => getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: value.bucket, Key: objectKey }),
    { expiresIn },
  ));
}

export async function confirmObject(objectKey: string) {
  return withClient(({ value, s3 }) => s3.send(
    new HeadObjectCommand({ Bucket: value.bucket, Key: objectKey }),
  ));
}

export async function readPublicObject(objectKey: string) {
  assertStorageObjectBoundary(objectKey, "public_ugc");
  return withClient(({ value, s3 }) => s3.send(
    new GetObjectCommand({ Bucket: value.bucket, Key: objectKey }),
  ));
}

// 安装包不是 UGC，走独立的 public/downloads/ 前缀；仍然只允许这个前缀，
// 避免把任意对象包装成可下载文件。
const PUBLIC_DOWNLOAD_PREFIX = "public/downloads/";

function assertPublicDownloadKey(objectKey: string) {
  if (
    !objectKey.startsWith(PUBLIC_DOWNLOAD_PREFIX) ||
    objectKey.includes("..") ||
    objectKey.includes("\\")
  ) {
    throw new ApiError(400, "invalid_object_key", "存储对象路径不符合安全边界。" );
  }
}

export async function headPublicDownloadObject(objectKey: string) {
  assertPublicDownloadKey(objectKey);
  return withClient(({ value, s3 }) => s3.send(
    new HeadObjectCommand({ Bucket: value.bucket, Key: objectKey }),
  ));
}

export async function readPublicDownloadObject(objectKey: string, range?: string | null) {
  assertPublicDownloadKey(objectKey);
  return withClient(({ value, s3 }) => s3.send(
    new GetObjectCommand({
      Bucket: value.bucket,
      Key: objectKey,
      ...(range ? { Range: range } : {}),
    }),
  ));
}

export async function readObjectPrefix(objectKey: string, bytes = 65_536) {
  return withClient(async ({ value, s3 }) => {
    const response = await s3.send(new GetObjectCommand({
      Bucket: value.bucket,
      Key: objectKey,
      Range: `bytes=0-${Math.max(31, Math.min(bytes, 65_536)) - 1}`,
    }));
    if (!response.Body) throw new ApiError(400, "upload_empty", "上传文件为空。" );
    return Buffer.from(await response.Body.transformToByteArray());
  });
}

export function assertImageMagicBytes(bytes: Buffer, mimeType: string) {
  const matches =
    (mimeType === "image/jpeg" && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    (mimeType === "image/png" && bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0) ||
    (mimeType === "image/gif" && bytes.length >= 10 && ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii")) && bytes.readUInt16LE(6) > 0 && bytes.readUInt16LE(8) > 0) ||
    (mimeType === "image/webp" && bytes.length >= 16 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP");
  if (!matches) throw new ApiError(400, "media_signature_mismatch", "文件内容与声明的图片格式不一致。" );
}

/**
 * Local HTTP browser uploads share signatures with a TLS-only scanner through
 * the QA gateway. Its proxy preserves the signed Host header; no re-signing or
 * production scanner protocol exception is needed.
 */
export function scannerTransportUrl(value: string, env: NodeJS.ProcessEnv = process.env) {
  if (env.APP_ENV !== "local-test" || env.NEXT_PUBLIC_APP_URL !== "http://127.0.0.1:3240" ||
    env.R2_ENDPOINT !== "http://127.0.0.1:13900" || env.R2_BUCKET !== "gwtxq-local-qa-media") return value;
  const url = new URL(value);
  if (url.origin !== "http://127.0.0.1:13900" || url.username || url.password ||
    !url.pathname.startsWith("/gwtxq-local-qa-media/")) return value;
  url.protocol = "https:";
  url.port = "9445";
  return url.toString();
}

export async function scanUploadedObject(input: {
  objectKey: string;
  mimeType: string;
  byteSize: number;
  derivativeUploads?: Array<{
    name: PublicMediaVariant;
    uploadUrl: string;
  }>;
  sourceUpload?: {
    uploadUrl: string;
    mimeType: string;
  };
}) {
  if (/svg|html|javascript|executable|x-msdownload|x-sh/i.test(input.mimeType)) {
    throw new ApiError(400, "unsafe_media_type", "不允许上传可执行或脚本文件。" );
  }
  const prefix = await readObjectPrefix(input.objectKey);
  assertImageMagicBytes(prefix, input.mimeType);
  const scannerUrl = process.env.MALWARE_SCANNER_URL?.trim();
  const scannerToken = process.env.MALWARE_SCANNER_TOKEN?.trim();
  if (!scannerUrl || !scannerToken) {
    if (process.env.APP_ENV === "production" && process.env.UPLOAD_SCANNER_MODE !== "basic") {
      throw new ApiError(503, "scanner_not_configured", "上传安全扫描服务尚未配置。" );
    }
    return { verdict: "basic_pass" as const, provider: "local_signature" as const };
  }
  const privateReadUrl = await createSignedReadUrl(input.objectKey);
  let response: Response;
  try {
    response = await fetch(scannerUrl, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${scannerToken}` },
      body: JSON.stringify({
        objectUrl: scannerTransportUrl(privateReadUrl),
        mimeType: input.mimeType,
        byteSize: input.byteSize,
        derivativeUploads: input.derivativeUploads?.map(target => ({ ...target, uploadUrl: scannerTransportUrl(target.uploadUrl) })),
        sourceUpload: input.sourceUpload
          ? { ...input.sourceUpload, uploadUrl: scannerTransportUrl(input.sourceUpload.uploadUrl) }
          : undefined,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
  } catch (error) {
    await captureProductionEvent({ category: "upload", event: "malware_scanner_unavailable", result: "failure", error, metadata: { mimeType: input.mimeType, byteSize: input.byteSize } });
    throw new ApiError(503, "scanner_unavailable", "上传安全扫描暂不可用，请稍后重试。" );
  }
  const result = await response.json().catch(() => null) as {
    verdict?: unknown;
    processing?: {
      source?: { width?: number; height?: number; byteSize?: number; mimeType?: string; normalized?: boolean };
      variants?: Array<{
        name?: string;
        width?: number;
        height?: number;
        byteSize?: number;
        mimeType?: string;
      }>;
      durationMs?: number;
      cpuMs?: number;
      rssBefore?: number;
      rssAfter?: number;
    } | null;
  } | null;
  if (!response.ok || result?.verdict !== "clean") {
    // Only a confirmed infection is permanent. The scanner's generic 400
    // "rejected" also covers object-download/processing failures, so it cannot
    // identify bad content. All uncertain results stay quarantined for retry.
    const permanentlyRejected =
      response.status === 422 && result?.verdict === "infected";
    await captureProductionEvent({ category: "upload", event: permanentlyRejected ? "malware_scan_rejected" : "malware_scanner_unavailable", result: permanentlyRejected ? "warning" : "failure", metadata: { status: response.status, verdict: typeof result?.verdict === "string" ? result.verdict : "unknown" } });
    if (permanentlyRejected) {
      throw new ApiError(400, "media_quarantined", "图片未通过安全检查，已停止使用。" );
    }
    throw new ApiError(503, "scanner_unavailable", "上传安全扫描暂不可用，请稍后重试。" );
  }
  return {
    verdict: "clean" as const,
    provider: "external" as const,
    processing: result?.processing ?? null,
  };
}

export async function deleteObject(objectKey: string) {
  return withClient(async ({ value, s3 }) => {
    await s3.send(
    new DeleteObjectCommand({ Bucket: value.bucket, Key: objectKey }),
    );
  });
}

export async function deleteMediaObjectSet(objectKey: string, purpose: string) {
  const keys = objectKey.startsWith("public/ugc/")
    ? [
        objectKey,
        ...publicMediaVariantSpecs(purpose).map((spec) =>
          mediaVariantObjectKey(objectKey, spec.name),
        ),
      ]
    : [objectKey];
  const results = await Promise.allSettled(keys.map((key) => deleteObject(key)));
  const failures = results.filter((item): item is PromiseRejectedResult => item.status === "rejected");
  if (failures.length) {
    throw new AggregateError(failures.map((item) => item.reason), "Media object set deletion incomplete");
  }
  return {
    deleted: results.filter((item) => item.status === "fulfilled").length,
    failed: results.filter((item) => item.status === "rejected").length,
  };
}

export function publicMediaUrl(objectKey: string) {
  if (objectKey.startsWith("private/")) throw new ApiError(403, "private_media_not_public", "私有材料不能生成公开地址。" );
  const base = process.env.R2_PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (!base)
    throw new ApiError(503, "media_unavailable", "图片公开地址尚未配置。");
  return `${base}/${objectKey.split("/").map(encodeURIComponent).join("/")}`;
}

export function r2Configured() {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_ENDPOINT &&
      process.env.R2_BUCKET &&
      process.env.R2_PUBLIC_BASE_URL,
  );
}

export function malwareScannerConfigured() {
  return Boolean(
    process.env.UPLOAD_SCANNER_MODE === "required" &&
      process.env.MALWARE_SCANNER_URL &&
      process.env.MALWARE_SCANNER_TOKEN,
  );
}

export async function probeMalwareScanner() {
  const url = process.env.MALWARE_SCANNER_URL?.trim();
  const token = process.env.MALWARE_SCANNER_TOKEN?.trim();
  if (!url || !token) return false;
  try {
    const response = await fetch(new URL("/health", url), {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(2_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function probeR2() {
  if (!r2Configured()) return false;
  return withClient(async ({ value, s3 }) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);
    try {
      await s3.send(
        new HeadBucketCommand({ Bucket: value.bucket }),
        { abortSignal: controller.signal },
      );
      return true;
    } finally {
      clearTimeout(timeout);
    }
  });
}

export async function probeR2ReadWrite() {
  if (!r2Configured()) return false;
  return withClient(async ({ value, s3 }) => {
    const objectKey = `private/health/${process.env.APP_RELEASE || "unknown"}/${randomUUID()}.txt`;
    const expected = Buffer.from("gwtxq-r2-smoke", "utf8");
    try {
      await s3.send(new PutObjectCommand({
        Bucket: value.bucket,
        Key: objectKey,
        Body: expected,
        ContentType: "text/plain",
      }));
      const response = await s3.send(new GetObjectCommand({ Bucket: value.bucket, Key: objectKey }));
      if (!response.Body) return false;
      const actual = Buffer.from(await response.Body.transformToByteArray());
      return actual.equals(expected);
    } finally {
      await s3.send(new DeleteObjectCommand({ Bucket: value.bucket, Key: objectKey })).catch(() => undefined);
    }
  });
}
