import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { withApi, ApiError } from "@/lib/server/api-response";
import { requireVerifiedAccount } from "@/lib/server/auth/session";
import { requireCapability } from "@/lib/server/capability-policy";
import { getDatabase } from "@/lib/server/db/client";
import { mediaAssets } from "@/lib/server/db/schema";
import { assertModerationCapability } from "@/lib/server/moderation-service";
import {
  confirmObject,
  createDerivativeUploadTargets,
  createUploadUrl,
  finalObjectKey,
  promoteQuarantinedObject,
  publicMediaUrl,
  scanUploadedObject,
} from "@/lib/server/r2";

const schema = z.object({
  mediaId: z.string().uuid(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireVerifiedAccount();
    const input = schema.parse(await request.json());
    const db = getDatabase();
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(
        and(
          eq(mediaAssets.id, input.mediaId),
          eq(mediaAssets.ownerId, viewer.user.id),
        ),
      )
      .limit(1);
    if (!asset) {
      throw new ApiError(404, "not_found", "图片记录不存在。");
    }
    if (asset.status === "ready") return asset;
    if (asset.status !== "pending") {
      throw new ApiError(409, "media_not_pending", "该图片已停止处理。");
    }
    if (asset.purpose !== "verification") {
      await assertModerationCapability(viewer.user.id, "media.upload");
      await requireCapability(viewer, "media.upload");
    }
    const head = await confirmObject(asset.objectKey);
    if (!head.ContentLength || Number(head.ContentLength) > asset.byteSize + 1024) {
      throw new ApiError(
        400,
        "upload_mismatch",
        "上传文件与申请信息不一致。",
      );
    }
    if (head.ContentType && head.ContentType !== asset.mimeType) {
      throw new ApiError(
        400,
        "upload_mismatch",
        "上传文件类型与申请信息不一致。",
      );
    }
    const destinationKey = finalObjectKey({
      quarantineKey: asset.objectKey,
      ownerId: asset.ownerId,
      purpose: asset.purpose,
    });
    const derivativeTargets =
      asset.purpose === "verification"
        ? []
        : await createDerivativeUploadTargets({
            sourceObjectKey: destinationKey,
            purpose: asset.purpose,
          });
    // Bound the stored master (long edge 2048 / ~1.5MB) for every client,
    // including native uploads that cannot resize locally. Verification
    // evidence keeps its original bytes.
    const sourceUpload =
      asset.purpose !== "verification" &&
      ["image/jpeg", "image/png", "image/webp"].includes(asset.mimeType)
        ? {
            uploadUrl: await createUploadUrl(asset.objectKey, asset.mimeType),
            mimeType: asset.mimeType,
          }
        : undefined;
    let scanResult: Awaited<ReturnType<typeof scanUploadedObject>>;
    try {
      scanResult = await scanUploadedObject({
        objectKey: asset.objectKey,
        mimeType: asset.mimeType,
        byteSize: asset.byteSize,
        derivativeUploads: derivativeTargets.map(({ name, uploadUrl }) => ({
          name,
          uploadUrl,
        })),
        sourceUpload,
      });
      if (
        process.env.APP_ENV === "production" &&
        asset.purpose !== "verification" &&
        scanResult.processing?.variants?.length !== derivativeTargets.length
      ) {
        throw new ApiError(
          503,
          "media_processing_incomplete",
          "图片优化暂未完成，请稍后重试。",
        );
      }
    } catch (error) {
      // Another completion may already have published these same derivative
      // keys. Preserve them until uploads use isolated attempt keys and a
      // durable cleanup protocol can prove that no writer remains in flight.
      const permanentlyRejected =
        error instanceof ApiError &&
        [
          "unsafe_media_type",
          "media_signature_mismatch",
          "media_quarantined",
          "upload_empty",
        ].includes(error.code);
      if (permanentlyRejected) {
        await db
          .update(mediaAssets)
          .set({
            status: "failed",
            auditStatus: "rejected",
            updatedAt: new Date(),
          })
          .where(and(eq(mediaAssets.id, asset.id), eq(mediaAssets.status, "pending")));
      }
      throw error;
    }
    await promoteQuarantinedObject({
      sourceKey: asset.objectKey,
      destinationKey,
      mimeType: asset.mimeType,
    });
    const [updated] = await db
      .update(mediaAssets)
      .set({
        status: "ready",
        auditStatus: "approved",
        byteSize: scanResult.processing?.source?.byteSize ?? asset.byteSize,
        width: scanResult.processing?.source?.width ?? input.width,
        height: scanResult.processing?.source?.height ?? input.height,
        objectKey: destinationKey,
        publicUrl:
          asset.purpose === "verification"
            ? null
            : publicMediaUrl(destinationKey),
        updatedAt: new Date(),
      })
      .where(eq(mediaAssets.id, asset.id))
      .returning();
    return {
      ...updated,
      processing: scanResult.processing,
    };
  });
}
