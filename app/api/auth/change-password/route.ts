import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { hashPassword, verifyPassword } from "@/lib/server/auth/password";
import { passwordSchema } from "@/lib/server/auth/schemas";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { users } from "@/lib/server/db/schema";
import { deliverSecurityNotification } from "@/lib/server/email-delivery";

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }).parse(await request.json());
    if (!(await verifyPassword(input.currentPassword, viewer.user.passwordHash))) throw new ApiError(400, "invalid_password", "当前密码不正确。" );
    // Recheck the verified hash at the write boundary. PostgreSQL reevaluates
    // this predicate after waiting for a concurrent password reset/change.
    const changed = await getDatabase().update(users)
      .set({ passwordHash: await hashPassword(input.newPassword), updatedAt: new Date() })
      .where(and(eq(users.id, viewer.user.id), eq(users.passwordHash, viewer.user.passwordHash)))
      .returning({ id: users.id });
    if (!changed.length) throw new ApiError(409, "credentials_changed", "密码已被其他操作更新，请重新登录后再试。");
    await deliverSecurityNotification({
      to: viewer.user.email,
      template: "password_changed",
      eventId: viewer.user.id,
    }).catch(() => null);
    return { changed: true };
  });
}
