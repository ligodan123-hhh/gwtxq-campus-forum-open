"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import {
  CheckCircle2,
  Eye,
  LoaderCircle,
  RefreshCw,
  Copy,
  ExternalLink,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import { AdminListPagination } from "@/components/admin-list-pagination";
import { adminToast, AdminTableEmpty, AdminTableSkeleton } from "@/components/admin-polish";
import { Button } from "@/components/ui/button";
import { CampusDateField } from "@/components/ui/campus-date-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  ADMIN_LIST_UI_PAGE_SIZE,
  flattenAdminListPages,
  type AdminListPage,
} from "@/lib/admin-pagination";
import { campusDateInputToIso, campusDateKey } from "@/lib/campus-time";
import { formatRelativeTime } from "@/lib/utils";

type RequestItem = {
  id: string;
  type: "student" | "alumni" | "staff" | "organization" | "institution" | "campus_service";
  method: "campus_email" | "manual_document" | "school_sso" | "chsi_manual";
  evidenceType: "student_card" | "academic_portal" | "course_schedule" | "alumni_record" | "staff_record" | "organization_authorization" | "institution_authorization" | "campus_service_qualification" | "chsi_online_verification";
  status: string;
  college: string;
  year: string;
  stage: "undergraduate" | "graduate";
  campusEmail: string;
  submittedAt: string | null;
  evidenceCount: number;
  organization: { id: string; name: string; slug: string } | null;
  applicant: {
    id: string;
    handle: string;
    nickname: string;
    emailVerified: boolean;
  };
  credential: {
    status: "pending" | "duplicate_review" | "revealed" | "cleared" | "expired";
    duplicateReview: boolean;
    expiresAt: string;
    available: boolean;
    revealedAt?: string | null;
  } | null;
};

function identityTypeLabel(type: RequestItem["type"]) {
  if (type === "alumni") return "校友身份";
  if (type === "staff") return "教职工身份";
  if (type === "organization") return "校园组织";
  if (type === "institution") return "校园机构";
  if (type === "campus_service") return "校园服务商家";
  return "学生身份";
}

function evidenceLabel(type: RequestItem["evidenceType"]) {
  if (type === "chsi_online_verification") return "学信网在线验证报告";
  if (type === "student_card") return "学生证";
  if (type === "academic_portal") return "教务系统在读页面";
  if (type === "course_schedule") return "本学期课表";
  if (type === "alumni_record") return "校友关系材料";
  if (type === "staff_record") return "教职工关系材料";
  return "组织授权材料";
}
type Detail = RequestItem & {
  reviewNote: string;
  evidence: Array<{ mediaId: string; position: number }>;
  audit: Array<{ id: string; action: string; note: string; createdAt: string }>;
};
type VerificationListResponse = AdminListPage<RequestItem>;
type ChsiVerificationResult =
  | "VALID"
  | "INVALID"
  | "EXPIRED"
  | "MISMATCH"
  | "UNAVAILABLE"
  | "NEEDS_REVIEW";

const chsiResultOptions: Array<{ value: ChsiVerificationResult; label: string }> = [
  { value: "NEEDS_REVIEW", label: "待核验" },
  { value: "VALID", label: "有效" },
  { value: "INVALID", label: "验证码或报告无效" },
  { value: "EXPIRED", label: "报告已过期" },
  { value: "MISMATCH", label: "学校或在校状态不匹配" },
  { value: "UNAVAILABLE", label: "学信网暂时不可用" },
];

export function ServerAdminVerificationsClient({ embedded = false }: { embedded?: boolean }) {
  const [status, setStatus] = useState("pending");
  const [search, setSearch] = useState("");
  const [queryText, setQueryText] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [note, setNote] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (notice) adminToast(notice, /失败|错误|不能|拒绝|无法/.test(notice) ? "danger" : "success");
  }, [notice]);
  const [revealedCode, setRevealedCode] = useState("");
  const [checklist, setChecklist] = useState({
    reportValid: false,
    institutionMatches: false,
    activeEnrollment: false,
  });
  const [replaceExistingClaim, setReplaceExistingClaim] = useState(false);
  const [verificationResult, setVerificationResult] = useState<ChsiVerificationResult>("NEEDS_REVIEW");
  useEffect(() => {
    setRevealedCode("");
    setChecklist({ reportValid: false, institutionMatches: false, activeEnrollment: false });
    setReplaceExistingClaim(false);
    setVerificationResult("NEEDS_REVIEW");
  }, [selectedId]);
  const queue = useInfiniteQuery({
    queryKey: ["admin", "verifications", status, queryText],
    queryFn: ({ pageParam }) =>
      apiRequest<VerificationListResponse>(
        `/api/admin/verifications?status=${status}&q=${encodeURIComponent(queryText)}&limit=${ADMIN_LIST_UI_PAGE_SIZE}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: 1,
  });
  const requestItems = useMemo(
    () => flattenAdminListPages(queue.data?.pages, (item) => item.id),
    [queue.data?.pages],
  );
  const detail = useQuery({
    queryKey: ["admin", "verification", selectedId],
    queryFn: () => apiRequest<Detail>(`/api/admin/verifications/${selectedId}`),
    enabled: Boolean(selectedId),
  });
  const review = useMutation({
    mutationFn: (action: "approve" | "needs_changes" | "reject" | "revoke") =>
      apiRequest(`/api/admin/verifications/${selectedId}`, {
        method: "PATCH",
        body: JSON.stringify({
          action,
          note,
          expiresAt:
            action === "approve" && expiresAt
              ? campusDateInputToIso(expiresAt, "end")
              : null,
          checklist,
          replaceExistingClaim,
          verificationResult,
          reasonCode:
            detail.data?.method === "chsi_manual" && action !== "approve"
              ? `chsi_${verificationResult.toLowerCase()}`
              : undefined,
        }),
      }),
    onSuccess: () => {
      setNotice("审核结果已保存并通知申请人。");
      setSelectedId("");
      setNote("");
      setExpiresAt("");
      setRevealedCode("");
      setChecklist({ reportValid: false, institutionMatches: false, activeEnrollment: false });
      setReplaceExistingClaim(false);
      setVerificationResult("NEEDS_REVIEW");
      void queue.refetch();
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError ? error.message : "审核操作失败。",
      ),
  });
  const revealCredential = useMutation({
    mutationFn: () =>
      apiRequest<{ code: string; officialUrl: string }>(
        `/api/admin/verifications/${selectedId}/credential`,
        { method: "POST" },
      ),
    onSuccess: (result) => {
      setRevealedCode(result.code);
      setNotice("临时验证码已显示，本次查看已写入审计。请勿截图或粘贴到非官方页面。");
      window.open(result.officialUrl, "_blank", "noopener,noreferrer");
    },
    onError: (error) =>
      setNotice(error instanceof ApiClientError ? error.message : "读取临时凭证失败。"),
  });
  async function openEvidence(mediaId: string) {
    if (!selectedId) return;
    try {
      const result = await apiRequest<{ url: string }>(
        `/api/verifications/${selectedId}/evidence/${mediaId}`,
      );
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setNotice(
        error instanceof ApiClientError ? error.message : "无法读取证明图片。",
      );
    }
  }
  const chsiActionableFailure = ["INVALID", "EXPIRED", "MISMATCH"].includes(
    verificationResult,
  );
  const chsiApprovalReady =
    verificationResult === "VALID"
    && Object.values(checklist).every(Boolean)
    && (!detail.data?.credential?.duplicateReview || replaceExistingClaim);
  if (
    queue.isError &&
    !queue.data &&
    queue.error instanceof ApiClientError &&
    queue.error.status === 403
  )
    return (
      <div className="mx-auto max-w-[620px] p-6 text-center">
        <ShieldCheck className="mx-auto size-9 text-muted-foreground" />
        <h1 className="mt-3 font-semibold">无法进入认证审核后台</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          当前账号没有管理员或审核员权限。
        </p>
      </div>
    );
  return (
    <div className={embedded ? "mx-auto min-h-dvh w-full max-w-[1100px] px-4 pb-16 pt-7 sm:px-6" : "mx-auto min-h-dvh w-full max-w-[900px] px-4 pb-24 pt-5"}>
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-primary">管理后台</p>
          <h1 className="mt-1 text-[24px] font-black">学生认证审核</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            当前只开放广外在校生申请；历史身份记录仍可追溯
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => void queue.refetch()}
        >
          <RefreshCw className="size-4" />
        </Button>
      </header>
      {embedded ? null : <nav className="mt-5 grid grid-cols-2 gap-2 rounded-[16px] bg-secondary/55 p-1 sm:flex">
        <Link
          href="/admin"
          className="flex min-h-10 items-center justify-center rounded-[12px] bg-card px-3 text-sm font-semibold text-primary shadow-sm"
        >
          身份审核
        </Link>
        <Link
          href="/admin?section=reports"
          className="flex min-h-10 items-center justify-center rounded-[12px] px-3 text-sm font-semibold text-muted-foreground"
        >
          举报处理
        </Link>
      </nav>}
      <nav className="mt-5 flex gap-2 overflow-x-auto">
        {[
          { id: "pending", label: "待审核" },
          { id: "needs_changes", label: "待补充" },
          { id: "approved", label: "已通过" },
          { id: "rejected", label: "未通过" },
          { id: "revoked", label: "已撤销" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            className={`min-h-10 shrink-0 rounded-[11px] px-3 text-sm font-semibold ${status === item.id ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}
            onClick={() => {
              setStatus(item.id);
              setSelectedId("");
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setQueryText(search.trim());
          setSelectedId("");
        }}
      >
        <Input
          value={search}
          aria-label="搜索认证申请"
          placeholder="搜索昵称、用户名、学院或认证邮箱"
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button type="submit" variant="outline">
          搜索
        </Button>
      </form>
      {notice ? (
        <p
          role="status"
          className="mt-3 rounded-[13px] bg-primary/10 p-3 text-sm text-primary"
        >
          {notice}
        </p>
      ) : null}
      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(320px,.9fr)]">
        <section className="grid content-start gap-3">
          {queue.isLoading ? (
            <AdminTableSkeleton rows={5} columns={3} />
          ) : queue.isError && !queue.data ? (
            <div className="theme-card rounded-[18px] p-7 text-center">
              <p className="text-sm text-destructive">认证申请加载失败。</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3"
                onClick={() => void queue.refetch()}
              >
                重试
              </Button>
            </div>
          ) : requestItems.length ? (
            <>
              {requestItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`theme-card min-h-24 rounded-[18px] p-4 text-left ${selectedId === item.id ? "ring-2 ring-primary/35" : ""}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold">
                      {item.applicant.nickname}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {item.submittedAt
                        ? formatRelativeTime(item.submittedAt)
                        : "未提交"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {identityTypeLabel(item.type)} ·{" "}
                    {item.organization?.name ?? item.college}
                    {item.year ? ` · ${item.year}` : ""}
                  </p>
                  <p className="mt-2 text-xs text-primary">
                    {item.method === "chsi_manual"
                      ? item.credential?.duplicateReview
                        ? "重复凭证 · 需要人工迁移复核"
                        : `临时凭证 · ${item.credential?.status ?? "状态未知"}`
                      : `${item.evidenceCount} 张脱敏证明图`}
                  </p>
                </button>
              ))}
              <div className="overflow-hidden rounded-[16px] border border-border/70 bg-card">
                <AdminListPagination
                  total={requestItems.length}
                  hasMore={Boolean(queue.hasNextPage)}
                  isLoadingMore={queue.isFetchingNextPage}
                  isLoadMoreError={queue.isFetchNextPageError}
                  onLoadMore={() => {
                    if (!queue.hasNextPage || queue.isFetchingNextPage) return;
                    void queue.fetchNextPage();
                  }}
                  onRetry={() => void queue.fetchNextPage()}
                />
              </div>
            </>
          ) : (
            <AdminTableEmpty title="暂无待认证申请" description="当前筛选下没有需要处理的身份认证申请。" />
          )}
        </section>
        <aside className="theme-card min-h-64 rounded-[20px] p-4">
          {!selectedId ? (
            <div className="flex min-h-56 items-center justify-center text-sm text-muted-foreground">
              选择一条申请查看详情
            </div>
          ) : detail.isLoading ? (
            <AdminTableSkeleton rows={3} columns={2} />
          ) : detail.data ? (
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">
                    {detail.data.applicant.nickname}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    @{detail.data.applicant.handle}{detail.data.organization ? ` · ${detail.data.organization.name}` : ""}
                  </p>
                </div>
                <span className="rounded-[8px] bg-secondary px-2 py-1 text-xs">
                  {detail.data.status}
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">证明类型</dt>
                  <dd className="mt-1">{evidenceLabel(detail.data.evidenceType)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">认证主体</dt>
                  <dd className="mt-1 break-all">{detail.data.organization?.name ?? identityTypeLabel(detail.data.type)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">资料范围</dt>
                  <dd className="mt-1">仅核验申请主体与校园关系</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">邮箱状态</dt>
                  <dd className="mt-1">{detail.data.applicant.emailVerified ? "登录邮箱已验证" : "登录邮箱未验证"}</dd>
                </div>
              </dl>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {detail.data.evidence.map((item, index) => (
                  <Button
                    key={item.mediaId}
                    type="button"
                    variant="outline"
                    className="h-12"
                    onClick={() => void openEvidence(item.mediaId)}
                  >
                    <Eye className="size-4" />
                    材料 {index + 1}
                  </Button>
                ))}
              </div>
              {detail.data.method === "chsi_manual" ? (
                <section className="mt-4 rounded-[14px] border border-border/70 bg-secondary/25 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">临时核验凭证</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {detail.data.credential?.duplicateReview
                          ? "检测到相同报告指纹用于其他账号，不能自动通过。"
                          : `状态：${detail.data.credential?.status ?? "不可用"}`}
                      </p>
                    </div>
                    {detail.data.credential?.available ? (
                      <Button type="button" size="sm" variant="outline" disabled={revealCredential.isPending} onClick={() => revealCredential.mutate()}>
                        <ExternalLink className="size-4" />
                        {revealedCode ? "重试核验" : "显式查看"}
                      </Button>
                    ) : null}
                  </div>
                  {revealedCode ? (
                    <div className="mt-3 flex items-center gap-2 rounded-[11px] bg-card p-2">
                      <code className="min-w-0 flex-1 select-all text-sm font-bold tracking-wider">{revealedCode}</code>
                      <Button type="button" size="icon" variant="ghost" aria-label="复制临时验证码" onClick={() => void navigator.clipboard.writeText(revealedCode)}><Copy className="size-4" /></Button>
                    </div>
                  ) : null}
                </section>
              ) : null}
              {detail.data.status === "pending" ? (
                <div className="mt-4 border-t border-border/60 pt-4">
                  <Textarea
                    value={note}
                    placeholder="拒绝或要求补充时必须填写说明"
                    className="min-h-24"
                    onChange={(event) => setNote(event.target.value)}
                  />
                  {detail.data.method === "chsi_manual" ? (
                    <div className="mt-3 grid gap-2 rounded-[13px] bg-secondary/35 p-3 text-sm">
                      <label className="grid gap-1.5 font-semibold">
                        核验结论
                        <select
                          value={verificationResult}
                          className="min-h-11 rounded-[10px] border border-input bg-card px-3 font-normal"
                          onChange={(event) => setVerificationResult(event.target.value as ChsiVerificationResult)}
                        >
                          {chsiResultOptions.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </label>
                      {verificationResult === "UNAVAILABLE" ? (
                        <div className="rounded-[10px] border border-amber-500/30 bg-amber-500/10 p-2 text-xs leading-5 text-amber-800 dark:text-amber-200">
                          第三方暂时不可用不属于用户过错。请稍后点击“重试核验”，不要通过或拒绝。
                        </div>
                      ) : null}
                      {[
                        ["reportValid", "报告仍在有效期内"],
                        ["institutionMatches", "学校为广东外语外贸大学"],
                        ["activeEnrollment", "当前报告能够证明有效在校学籍"],
                      ].map(([key, label]) => (
                        <label key={key} className="flex min-h-11 items-center gap-3">
                          <input type="checkbox" checked={checklist[key as keyof typeof checklist]} onChange={(event) => setChecklist((value) => ({ ...value, [key]: event.target.checked }))} />
                          <span>{label}</span>
                        </label>
                      ))}
                      {detail.data.credential?.duplicateReview ? (
                        <label className="flex min-h-11 items-center gap-3 border-t border-border/60 pt-2 font-semibold text-destructive">
                          <input type="checkbox" checked={replaceExistingClaim} onChange={(event) => setReplaceExistingClaim(event.target.checked)} />
                          <span>确认撤销旧账号认证并迁移至当前账号</span>
                        </label>
                      ) : null}
                    </div>
                  ) : (
                    <CampusDateField
                      label="有效期（可选，留空为长期有效）"
                      value={expiresAt}
                      min={campusDateKey(new Date(Date.now() + 86_400_000)) ?? undefined}
                      wrapperClassName="mt-3 text-xs"
                      description="有效至所选日期的北京时间 23:59:59。"
                      onValueChange={setExpiresAt}
                    />
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {detail.data.method !== "chsi_manual" || chsiActionableFailure ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={review.isPending || !note.trim()}
                        onClick={() => review.mutate("needs_changes")}
                      >
                        {detail.data.method === "chsi_manual" ? "要求重新提交" : "要求补充"}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={
                        review.isPending ||
                        !note.trim() ||
                        (detail.data.method === "chsi_manual" && !chsiActionableFailure)
                      }
                      onClick={() => review.mutate("reject")}
                    >
                      <XCircle className="size-4" />
                      拒绝
                    </Button>
                    <Button
                      type="button"
                      className="col-span-2"
                      disabled={
                        review.isPending
                        || (detail.data.method === "chsi_manual" && !chsiApprovalReady)
                      }
                      onClick={() => review.mutate("approve")}
                    >
                      <CheckCircle2 className="size-4" />
                      通过并发放认证徽章
                    </Button>
                  </div>
                </div>
              ) : detail.data.status === "approved" ? (
                <div className="mt-4 border-t border-border/60 pt-4">
                  <Textarea
                    value={note}
                    placeholder="撤销认证必须填写原因"
                    onChange={(event) => setNote(event.target.value)}
                  />
                  <Button
                    type="button"
                    variant="destructive"
                    className="mt-3 w-full"
                    disabled={review.isPending}
                    onClick={() => review.mutate("revoke")}
                  >
                    撤销认证
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">无法读取申请。</p>
          )}
        </aside>
      </div>
    </div>
  );
}
