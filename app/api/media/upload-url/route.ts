import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { withApi, ApiError } from "@/lib/server/api-response";
import { requireVerifiedAccount } from "@/lib/server/auth/session";
import { requireCapability } from "@/lib/server/capability-policy";
import { getDatabase } from "@/lib/server/db/client";
import { mediaAssets, users } from "@/lib/server/db/schema";
import { assertModerationCapability } from "@/lib/server/moderation-service";
import { assertImage, createUploadUrl, storageObjectPrefix } from "@/lib/server/r2";

const schema = z.object({
  mimeType: z.string(),
  byteSize: z.number().int().positive(),
  purpose: z.enum([
    "post",
    "comment",
    "message",
    "avatar",
    "cover",
    "verification",
    "circle-avatar",
  ]),
  extension: z.enum(["jpg", "jpeg", "png", "webp", "gif"]),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireVerifiedAccount();
    const input = schema.parse(await request.json());
    if (input.purpose !== "verification") {
      await assertModerationCapability(viewer.user.id, "media.upload");
      await requireCapability(viewer, "media.upload");
    }
    if (input.purpose === "verification" && input.extension === "gif") {
      throw new ApiError(
        400,
        "invalid_verification_media",
        "认证材料仅支持 JPEG、PNG 或 WebP。",
      );
    }
    assertImage(input.mimeType, input.byteSize);
    if (input.purpose === "verification" && input.byteSize > 5 * 1024 * 1024) {
      throw new ApiError(
        400,
        "media_too_large",
        "认证材料单张不能超过 5MB。",
      );
    }
    const mediaId = randomUUID();
    const now = new Date();
    const prefix = storageObjectPrefix({
      objectClass: "quarantine",
      ownerId: viewer.user.id,
      purpose: input.purpose,
    });
    const objectKey = `${prefix}/${now.getUTCFullYear()}/${String(
      now.getUTCMonth() + 1,
    ).padStart(2, "0")}/${mediaId}.${input.extension}`;
    await getDatabase().transaction(async (tx) => {
      const [owner] = await tx.select({ lifecycleStatus: users.lifecycleStatus }).from(users)
        .where(eq(users.id, viewer.user.id)).for("update");
      if (!owner || owner.lifecycleStatus !== "active") {
        throw new ApiError(403, "account_pending_deletion", "账号正在注销，暂时不能上传图片。");
      }
      await tx.insert(mediaAssets).values({
        id: mediaId,
        ownerId: viewer.user.id,
        objectKey,
        purpose: input.purpose,
        mimeType: input.mimeType,
        byteSize: input.byteSize,
      });
    });
    return {
      mediaId,
      objectKey,
      uploadUrl: await createUploadUrl(objectKey, input.mimeType),
      expiresIn: 300,
    };
  });
}
