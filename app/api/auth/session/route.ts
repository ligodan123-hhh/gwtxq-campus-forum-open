import { withApi } from "@/lib/server/api-response";
import { getSessionViewer } from "@/lib/server/auth/session";
import { getCampusCapabilities } from "@/lib/campus-capabilities";

export async function GET() {
  return withApi(async () => {
    const viewer = await getSessionViewer();
    if (!viewer) return { authenticated: false };
    // 平台官方账号不参与在校生认证，但校园功能（建圈、报名活动、媒体发布）
    // 一律按「已认证」对待；数据库里的真实认证状态保持不变。
    const campusAccessStatus = viewer.officialAccount
      ? "approved"
      : viewer.user.campusAccessStatus;
    return {
      authenticated: true,
      user: {
        id: viewer.user.id,
        email: viewer.user.email,
        handle: viewer.user.handle,
        emailVerified: viewer.user.emailVerified,
        campusAccessStatus,
        officialAccount: viewer.officialAccount,
      },
      capabilities: getCampusCapabilities({
        emailVerified: viewer.user.emailVerified,
        campusAccessStatus,
      }),
      profile: viewer.profile,
    };
  });
}