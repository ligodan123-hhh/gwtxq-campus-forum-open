import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AdminShell } from "@/components/admin-shell";
import { ServerAdminActivitiesClient } from "@/components/server-admin-activities-client";
import { ServerAdminGovernanceClient } from "@/components/server-admin-governance-client";
import { ServerAdminAnnouncementsClient } from "@/components/server-admin-announcements-client";
import { ServerAdminEmailDeliveriesClient } from "@/components/server-admin-email-deliveries-client";
import { ServerAdminFeedbackClient } from "@/components/server-admin-feedback-client";
import { ServerAdminCommunityOpsClient } from "@/components/server-admin-community-ops-client";
import { ServerAdminOperationsClient } from "@/components/server-admin-operations-client";
import { ServerAdminPoliciesClient } from "@/components/server-admin-policies-client";
import { ServerAdminRecognitionClient } from "@/components/server-admin-recognition-client";
import { ServerAdminVerificationsClient } from "@/components/server-admin-verifications-client";
import {
  ADMIN_SECTION_ORDER,
  allowedAdminSections,
  type AdminSection,
} from "@/lib/management";
import { getStaffViewer } from "@/lib/server/auth/staff";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { staffPlatformScope } from "@/lib/server/management-authorization";

export const metadata: Metadata = {
  title: "平台后台 - 校园同学圈",
};

const GOVERNANCE_SECTIONS = [
  "overview",
  "cases",
  "appeals",
  "audit",
] as const;
const RECOGNITION_SECTIONS = ["badges", "roles", "growth"] as const;

function isAdminSection(value: string): value is AdminSection {
  return ADMIN_SECTION_ORDER.includes(value as AdminSection);
}

function AccessState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <main className="mx-auto min-h-dvh max-w-[760px] px-4 py-12">
      <section className="rounded-[16px] border border-border bg-card p-7 text-center">
        <p className="text-xs font-semibold text-destructive">访问受限</p>
        <h1 className="mt-2 text-xl font-semibold">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {description}
        </p>
      </section>
    </main>
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return (
      <AccessState
        title="平台治理后台暂不可用"
        description="当前无法连接治理服务，请稍后重试。"
      />
    );
  }

  const viewer = await getStaffViewer();
  if (!viewer) {
    redirect("/admin/login");
  }
  if (viewer.staffAccount.requiresPasswordReset) {
    redirect("/admin/password");
  }
  if (!viewer.mfaVerifiedAt) {
    redirect("/admin/login?reason=mfa_required");
  }

  const platformScope = staffPlatformScope(viewer.staffAccount.role);

  const allowedSections = allowedAdminSections(platformScope.capabilities);
  const rawSection = (await searchParams).section;
  const requested =
    rawSection === "reports"
      ? "cases"
      : rawSection && isAdminSection(rawSection)
        ? rawSection
        : null;
  if (requested && !allowedSections.includes(requested)) {
    return (
      <AccessState
        title="当前角色没有该模块权限"
        description={`你的管理身份是“${platformScope.roleLabel}”。页面入口和 API 都会按真实能力重新校验。`}
      />
    );
  }

  const section = requested ?? allowedSections[0];
  if (!section) {
    return (
      <AccessState
        title="当前角色没有可用后台模块"
        description="角色记录存在，但没有生效中的平台能力。请联系另一位创始人检查后台账号。"
      />
    );
  }
  const staffRole = viewer.staffAccount.role === "owner"
    ? "admin"
    : "reviewer";

  if (
    GOVERNANCE_SECTIONS.includes(
      section as (typeof GOVERNANCE_SECTIONS)[number],
    )
  ) {
    return (
      <AdminShell
        allowedSections={allowedSections}
        roleLabel={platformScope.roleLabel}
      >
        <ServerAdminGovernanceClient
          section={section as (typeof GOVERNANCE_SECTIONS)[number]}
          staffRole={staffRole}
          staffUserId={viewer.user.id}
          allowedSections={allowedSections}
        />
      </AdminShell>
    );
  }

  if (section === "activities") {
    return (
      <AdminShell
        allowedSections={allowedSections}
        roleLabel={platformScope.roleLabel}
      >
        <ServerAdminActivitiesClient />
      </AdminShell>
    );
  }

  if (section === "verifications") {
    return (
      <AdminShell
        allowedSections={allowedSections}
        roleLabel={platformScope.roleLabel}
      >
        <ServerAdminVerificationsClient embedded />
      </AdminShell>
    );
  }

  if (section === "policies") {
    return (
      <AdminShell
        allowedSections={allowedSections}
        roleLabel={platformScope.roleLabel}
      >
        <ServerAdminPoliciesClient />
      </AdminShell>
    );
  }

  if (section === "community_ops") {
    return (
      <AdminShell
        allowedSections={allowedSections}
        roleLabel={platformScope.roleLabel}
      >
        <ServerAdminCommunityOpsClient />
      </AdminShell>
    );
  }

  if (section === "feedback") {
    return (
      <AdminShell
        allowedSections={allowedSections}
        roleLabel={platformScope.roleLabel}
      >
        <ServerAdminFeedbackClient />
      </AdminShell>
    );
  }

  if (section === "notifications") {
    return (
      <AdminShell
        allowedSections={allowedSections}
        roleLabel={platformScope.roleLabel}
      >
        <ServerAdminAnnouncementsClient />
      </AdminShell>
    );
  }

  if (section === "email_deliveries") {
    return (
      <AdminShell
        allowedSections={allowedSections}
        roleLabel={platformScope.roleLabel}
      >
        <ServerAdminEmailDeliveriesClient />
      </AdminShell>
    );
  }

  if (
    RECOGNITION_SECTIONS.includes(
      section as (typeof RECOGNITION_SECTIONS)[number],
    )
  ) {
    return (
      <AdminShell
        allowedSections={allowedSections}
        roleLabel={platformScope.roleLabel}
      >
        <ServerAdminRecognitionClient
          section={section as (typeof RECOGNITION_SECTIONS)[number]}
          staffRole={staffRole}
        />
      </AdminShell>
    );
  }

  return (
    <AdminShell
      allowedSections={allowedSections}
      roleLabel={platformScope.roleLabel}
    >
      <ServerAdminOperationsClient
        section={section}
        canControlRuntime={platformScope.capabilities.includes(
          "platform.admin",
        )}
      />
    </AdminShell>
  );
}
