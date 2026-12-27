import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

export type DownloadAssetMetadata = {
  fileName: string;
  exists: boolean;
  bytes: number | null;
  updatedAt: string | null;
  sha256: string | null;
  /** 安装包自身的版本号；读不到（非 Expo 包或旧包未写元数据）时为 null。 */
  version?: string | null;
  versionCode?: number | null;
};

const EMPTY: Omit<DownloadAssetMetadata, "fileName"> = {
  exists: false,
  bytes: null,
  updatedAt: null,
  sha256: null,
  version: null,
  versionCode: null,
};

const APK_CONFIG_ENTRY = "assets/app.config";

/**
 * 从 APK（zip）里读 Expo 内嵌的 `assets/app.config`，返回其版本信息。
 *
 * 下载页要显示「用户实际会装到的版本」，这个版本必须来自安装包本身，
 * 不能来自站点构建时读的 mobile/app.json —— 两者在换包期间可能不一致。
 * 读不到就返回 null，页面据此回落到构建版本并在有冲突时不瞎猜。
 */
export function readApkVersionFromBuffer(archive: Buffer): {
  version: string;
  versionCode: number | null;
} | null {
  const EOCD = 0x06054b50;
  const CENTRAL = 0x02014b50;
  let eocd = -1;
  for (let offset = archive.length - 22; offset >= 0 && offset >= archive.length - 66_000; offset -= 1) {
    if (archive.readUInt32LE(offset) === EOCD) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) return null;
  const entries = archive.readUInt16LE(eocd + 10);
  let cursor = archive.readUInt32LE(eocd + 16);
  const needle = Buffer.from(APK_CONFIG_ENTRY, "utf8");
  for (let index = 0; index < entries; index += 1) {
    if (archive.readUInt32LE(cursor) !== CENTRAL) return null;
    const method = archive.readUInt16LE(cursor + 10);
    const compressedSize = archive.readUInt32LE(cursor + 20);
    const uncompressedSize = archive.readUInt32LE(cursor + 24);
    const nameLength = archive.readUInt16LE(cursor + 28);
    const extraLength = archive.readUInt16LE(cursor + 30);
    const commentLength = archive.readUInt16LE(cursor + 32);
    const localOffset = archive.readUInt32LE(cursor + 42);
    const nameStart = cursor + 46;
    if (archive.subarray(nameStart, nameStart + nameLength).equals(needle)) {
      const localNameLength = archive.readUInt16LE(localOffset + 26);
      const localExtraLength = archive.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const data = archive.subarray(start, start + compressedSize);
      let raw: Buffer;
      if (method === 0) raw = data.subarray(0, uncompressedSize);
      else if (method === 8) raw = inflateRawSync(data);
      else return null;
      try {
        const config = JSON.parse(raw.toString("utf8")) as {
          version?: unknown;
          android?: { versionCode?: unknown };
        };
        const version = typeof config.version === "string" ? config.version.trim() : "";
        if (!version) return null;
        const code = Number(config.android?.versionCode);
        return { version, versionCode: Number.isInteger(code) && code > 0 ? code : null };
      } catch {
        return null;
      }
    }
    cursor = nameStart + nameLength + extraLength + commentLength;
  }
  return null;
}

/**
 * 读取下载页实际对外提供的安装包信息。
 *
 * 安装包不进 Git，也不一定在每次构建时都存在（例如候选包里由发布流程注入），
 * 因此缺失时必须返回 exists=false 而不是抛错，页面据此隐藏大小/日期/校验值，
 * 避免把过期的硬编码数字展示给用户。
 */
export async function readDownloadAsset(
  directory: string,
  fileName: string,
  options: { hash?: boolean } = {},
): Promise<DownloadAssetMetadata> {
  const filePath = path.join(directory, fileName);
  let info;
  try {
    info = await stat(filePath);
  } catch {
    return { fileName, ...EMPTY };
  }
  if (!info.isFile()) {
    return { fileName, ...EMPTY };
  }
  let sha256: string | null = null;
  let version: string | null = null;
  let versionCode: number | null = null;
  if (options.hash) {
    try {
      const content = await readFile(filePath);
      sha256 = createHash("sha256").update(content).digest("hex");
      if (fileName.endsWith(".apk")) {
        const apk = readApkVersionFromBuffer(content);
        version = apk?.version ?? null;
        versionCode = apk?.versionCode ?? null;
      }
    } catch {
      sha256 = null;
    }
  }
  return {
    fileName,
    exists: true,
    bytes: info.size,
    updatedAt: info.mtime.toISOString().slice(0, 10),
    sha256,
    version,
    versionCode,
  };
}

/** 把字节数格式化成下载页展示用的「约 97 MB」；无效输入返回 null。 */
export function formatMegabytes(bytes: number | null | undefined): string | null {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) {
    return null;
  }
  const megabytes = bytes / (1024 * 1024);
  return `约 ${megabytes < 10 ? megabytes.toFixed(1) : Math.round(megabytes)} MB`;
}