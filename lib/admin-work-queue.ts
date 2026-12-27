import type { AdminSection } from "./management";

export type AdminWorkCounts = { openCases: number; openAppeals: number; pendingVerifications: number };

export function adminWorkItems(allowedSections: AdminSection[], counts?: AdminWorkCounts) {
  const entries: { section: AdminSection; label: string; count: number | undefined; description: string }[] = [
    { section: "cases", label: "举报案件", count: counts?.openCases, description: "查看线索、证据与处理记录" },
    { section: "appeals", label: "申诉复核", count: counts?.openAppeals, description: "复核处置与同学的补充说明" },
    { section: "verifications", label: "身份审核", count: counts?.pendingVerifications, description: "核对校园身份认证申请" },
  ];
  return entries.filter(item => allowedSections.includes(item.section));
}
