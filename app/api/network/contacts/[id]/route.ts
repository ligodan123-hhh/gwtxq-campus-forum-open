import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { updateNetworkContactPreference } from "@/lib/server/network";

const updateSchema = z
  .object({
    pinned: z.boolean().optional(),
    remarkName: z.string().trim().max(32, "备注名不能超过 32 个字符。").nullable().optional(),
  })
  .refine(
    (value) => value.pinned !== undefined || value.remarkName !== undefined,
    { message: "至少需要修改一项联系人设置。" },
  );

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id } = await params;
    const contactUserId = z.string().uuid().parse(id);
    const input = updateSchema.parse(await request.json());
    return updateNetworkContactPreference({
      viewerId: viewer.user.id,
      contactUserId,
      ...input,
    });
  });
}
