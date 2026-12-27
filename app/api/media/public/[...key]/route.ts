import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { getDatabase } from "@/lib/server/db/client";
import { mediaAssets } from "@/lib/server/db/schema";
import { readPublicObject } from "@/lib/server/r2";
import {
  isPublicMediaVariant,
  mediaVariantObjectKey,
  publicMediaVariantSpecs,
} from "@/lib/media-variants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const { key } = await params;
  const objectKey = key.join("/");
  // Anonymous comments use an opaque asset ID so the URL cannot reveal the
  // account ID embedded in the storage key. Serve bytes here, never redirect.
  const assetId = key.length === 2 && key[0] === "asset" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(key[1])
    ? key[1]
    : null;
  const requestedVariant = new URL(request.url).searchParams.get("variant");
  if (requestedVariant && !isPublicMediaVariant(requestedVariant)) {
    return new NextResponse(null, { status: 404 });
  }
  const validatedVariant = requestedVariant && isPublicMediaVariant(requestedVariant)
    ? requestedVariant
    : null;
  if (
    !assetId && (
      !objectKey.startsWith("public/ugc/") ||
      objectKey.includes("..") ||
      objectKey.includes("\\")
    )
  ) {
    return new NextResponse(null, { status: 404 });
  }
  const [asset] = await getDatabase()
    .select({
      objectKey: mediaAssets.objectKey,
      mimeType: mediaAssets.mimeType,
      purpose: mediaAssets.purpose,
    })
    .from(mediaAssets)
    .where(
      and(
        assetId ? eq(mediaAssets.id, assetId) : eq(mediaAssets.objectKey, objectKey),
        eq(mediaAssets.status, "ready"),
        eq(mediaAssets.auditStatus, "approved"),
      ),
    )
    .limit(1);
  if (!asset || !asset.objectKey.startsWith("public/ugc/") ||
    asset.objectKey.includes("..") || asset.objectKey.includes("\\")) {
    return new NextResponse(null, { status: 404 });
  }
  if (
    validatedVariant &&
    !publicMediaVariantSpecs(asset.purpose).some(
      (spec) => spec.name === validatedVariant,
    )
  ) {
    return new NextResponse(null, { status: 404 });
  }

  try {
    const requestedObjectKey = validatedVariant
      ? mediaVariantObjectKey(asset.objectKey, validatedVariant)
      : asset.objectKey;
    let object;
    let servedVariant = validatedVariant ?? "original";
    try {
      object = await readPublicObject(requestedObjectKey);
    } catch (error) {
      if (!validatedVariant) throw error;
      object = await readPublicObject(asset.objectKey);
      servedVariant = "original-fallback";
    }
    if (!object.Body) return new NextResponse(null, { status: 404 });
    return new NextResponse(object.Body.transformToWebStream(), {
      headers: {
        "cache-control": "public, max-age=300, s-maxage=300",
        "content-type": object.ContentType || asset.mimeType,
        ...(object.ContentLength
          ? { "content-length": String(object.ContentLength) }
          : {}),
        ...(object.ETag ? { etag: object.ETag } : {}),
        "x-media-variant": servedVariant,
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
