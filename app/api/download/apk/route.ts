import { NextResponse } from "next/server";

import {
  DOWNLOAD_APK_CONTENT_TYPE,
  DOWNLOAD_APK_FILENAME,
  DOWNLOAD_APK_OBJECT_KEY,
  DOWNLOAD_APK_UNIVERSAL_FILENAME,
  DOWNLOAD_APK_UNIVERSAL_OBJECT_KEY,
  openRemoteDownload,
  readRemoteDownloadMetadata,
} from "@/lib/server/download-asset";
import { createPublicDownloadUrl, r2Configured } from "@/lib/server/r2";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type DownloadVariant = {
  objectKey: string;
  fileName: string;
  staticFallback: string;
};

/**
 * 默认包只带 arm64-v8a（覆盖几乎所有在售安卓机）；
 * `?variant=universal` 给 32 位老机型与 x86 模拟器。
 */
function resolveVariant(request: Request): DownloadVariant {
  const variant = new URL(request.url).searchParams.get("variant");
  if (variant === "universal") {
    return {
      objectKey: DOWNLOAD_APK_UNIVERSAL_OBJECT_KEY,
      fileName: DOWNLOAD_APK_UNIVERSAL_FILENAME,
      staticFallback: "/download/gwtxq-app-universal.apk",
    };
  }
  return {
    objectKey: DOWNLOAD_APK_OBJECT_KEY,
    fileName: DOWNLOAD_APK_FILENAME,
    staticFallback: "/download/gwtxq-app-latest.apk",
  };
}

function publicBase(request: Request) {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  const proto = forwardedProto || (request.url.startsWith("https:") ? "https" : "http");
  return host ? `${proto}://${host}` : request.url;
}

/**
 * 反向代理 / Cloudflare Tunnel 后面 `request.url` 里的主机是 127.0.0.1:3001，
 * 直接用它拼跳转会跳到内网地址，必须优先用代理转发的公开主机名。
 */
function redirectToStatic(request: Request, variant: DownloadVariant) {
  const response = NextResponse.redirect(new URL(variant.staticFallback, publicBase(request)), 307);
  // 回落目标会随发布变化，别让中间层把这条跳转缓存住。
  response.headers.set("cache-control", "no-store");
  return response;
}

/**
 * HEAD 只回答「这个包在不在、多大、什么类型」。
 * 不能让 HEAD 跟着 302 走：R2 的预签名 URL 是按 GET 签的，HEAD 打到对象存储会 403，
 * 监控/下载管理器会把这条当成安装包不可用（POST-08）。
 */
export async function HEAD(request: Request) {
  const variant = resolveVariant(request);
  if (!r2Configured()) {
    return redirectToStatic(request, variant);
  }
  try {
    const metadata = await readRemoteDownloadMetadata(variant.objectKey, variant.fileName);
    if (!metadata.exists) {
      return redirectToStatic(request, variant);
    }
    return new NextResponse(null, {
      status: 200,
      headers: {
        "accept-ranges": "bytes",
        // 头信息只为「包在不在、多大」服务；换包后最多一分钟内就应看到新大小。
        "cache-control": "public, max-age=60, s-maxage=60",
        "content-type": DOWNLOAD_APK_CONTENT_TYPE,
        "content-disposition": `attachment; filename="${variant.fileName}"`,
        ...(metadata.bytes ? { "content-length": String(metadata.bytes) } : {}),
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, {
      status: 503,
      headers: { "cache-control": "no-store", "retry-after": "30" },
    });
  }
}

/**
 * 安装包回源代理：R2 里有对象就流式转发，没配置 R2 或对象缺失的本地/测试环境
 * 回落到 public/download 下的静态文件。重新部署只换代码目录，安装包留在对象存储里。
 */
export async function GET(request: Request) {
  const variant = resolveVariant(request);
  if (!r2Configured()) {
    return redirectToStatic(request, variant);
  }
  try {
    // 对象存储可用但对象还没上传（例如 staging 桶里还没有正式包）时回落到静态文件，
    // 不能把「对象缺失」当成 503，否则下载入口会整站不可用。
    const metadata = await readRemoteDownloadMetadata(variant.objectKey, variant.fileName);
    if (!metadata.exists) {
      return redirectToStatic(request, variant);
    }
    // 优先让客户端直连对象存储：近 100 MB 经源站转发在宣传日会把上行带宽打满。
    // 签名失败（例如密钥缺失）时退回流式代理，下载入口不能因此变 5xx。
    const signed = await createPublicDownloadUrl(variant.objectKey).catch(() => null);
    if (signed) {
      return new NextResponse(null, {
        status: 302,
        headers: {
          location: signed,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }
    const range = request.headers.get("range");
    const object = await openRemoteDownload(variant.objectKey, range);
    if (!object.Body) {
      return new NextResponse(null, { status: 404 });
    }
    const partial = Boolean(object.ContentRange);
    return new NextResponse(object.Body.transformToWebStream(), {
      status: partial ? 206 : 200,
      headers: {
        "accept-ranges": "bytes",
        "cache-control": "public, max-age=300, s-maxage=300",
        "content-type": object.ContentType || DOWNLOAD_APK_CONTENT_TYPE,
        "content-disposition": `attachment; filename="${variant.fileName || DOWNLOAD_APK_FILENAME}"`,
        ...(object.ContentLength
          ? { "content-length": String(object.ContentLength) }
          : {}),
        ...(object.ContentRange ? { "content-range": object.ContentRange } : {}),
        ...(object.ETag ? { etag: object.ETag } : {}),
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, {
      status: 503,
      headers: { "cache-control": "no-store", "retry-after": "30" },
    });
  }
}