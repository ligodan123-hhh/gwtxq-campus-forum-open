import { Suspense } from "react";

import { AuthShell } from "@/components/auth-shell";
import { VerifyEmailClient } from "@/components/verify-email-client";

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <AuthShell title="验证你的邮箱" description="正在准备邮箱验证…">
          <div className="space-y-3" aria-hidden="true">
            <div className="h-12 animate-pulse rounded-[14px] bg-secondary" />
            <div className="h-12 animate-pulse rounded-[14px] bg-secondary" />
          </div>
        </AuthShell>
      }
    >
      <VerifyEmailClient />
    </Suspense>
  );
}
