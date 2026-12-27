import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";

import { withApi, ApiError } from "@/lib/server/api-response";
import { hashSecret, randomSixDigitCode } from "@/lib/server/auth/password";
import { requireVerifiedAccount } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { verificationCodes } from "@/lib/server/db/schema";
import {
  assertEmailDeliveryAvailable,
  deliverVerificationCode,
} from "@/lib/server/email-delivery";
import { campusEmailDomains, isCampusEmail } from "@/lib/server/identity";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";
import { testCodesEnabled } from "@/lib/server/test-mode";

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

function maskEmail(email: string) {
  const [name = "", domain = ""] = email.split("@");
  const visible = name.slice(0, 2);
  return `${visible}${"*".repeat(Math.max(2, name.length - 2))}@${domain}`;
}

export async function GET() {
  return withApi(async () => ({ domains: campusEmailDomains() }));
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireVerifiedAccount();
    const input = schema.parse(await request.json());
    if (!isCampusEmail(input.email)) {
      throw new ApiError(
        422,
        "unsupported_campus_email",
        "该邮箱不在当前支持的校园邮箱范围内，可改用人工资料审核。",
      );
    }
    assertEmailDeliveryAvailable();
    await Promise.all([
      enforceRateLimit({
        key: `campus-email:user:${viewer.user.id}`,
        limit: 5,
        windowMs: 60 * 60 * 1000,
      }),
      enforceRateLimit({
        key: `campus-email:ip:${requestIp(request)}`,
        limit: 10,
        windowMs: 60 * 60 * 1000,
      }),
    ]);

    const db = getDatabase();
    const [recent] = await db
      .select({ createdAt: verificationCodes.createdAt })
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.userId, viewer.user.id),
          eq(verificationCodes.kind, "campus_email"),
          eq(verificationCodes.target, input.email),
          isNull(verificationCodes.usedAt),
          gt(verificationCodes.createdAt, new Date(Date.now() - 60_000)),
        ),
      )
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1);
    if (recent) {
      throw new ApiError(429, "code_cooldown", "请等待 60 秒后再发送验证码。");
    }

    const code = randomSixDigitCode();
    const [record] = await db
      .insert(verificationCodes)
      .values({
        userId: viewer.user.id,
        kind: "campus_email",
        target: input.email,
        codeHash: hashSecret(code),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      })
      .returning({ id: verificationCodes.id });
    try {
      await deliverVerificationCode({
        to: input.email,
        code,
        purpose: "campus_identity",
      });
    } catch (error) {
      if (record) {
        await db
          .update(verificationCodes)
          .set({ usedAt: new Date() })
          .where(eq(verificationCodes.id, record.id));
      }
      throw error;
    }
    return {
      sent: true,
      email: maskEmail(input.email),
      expiresIn: 600,
      ...(testCodesEnabled() ? { testCode: code } : {}),
    };
  });
}
