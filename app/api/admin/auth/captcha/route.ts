import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";
import { createStaffCaptcha } from "@/lib/server/staff-captcha";
import { testCodesEnabled } from "@/lib/server/test-mode";

const purposeSchema = z.enum(["login", "privacy_access", "runtime_change"]);

export async function GET(request: Request) {
  return withApi(async () => {
    const purpose = purposeSchema.catch("login").parse(
      new URL(request.url).searchParams.get("purpose") ?? "login",
    );
    if (purpose === "privacy_access" || purpose === "runtime_change") {
      await requirePlatformCapability("platform.admin");
    }
    await enforceRateLimit({
      key: `staff-captcha:${purpose}:${requestIp(request)}`,
      limit: testCodesEnabled() ? 1_000 : 30,
      windowMs: 5 * 60 * 1_000,
      message: "验证码刷新过于频繁，请稍后再试。",
    });
    return createStaffCaptcha(purpose);
  });
}
