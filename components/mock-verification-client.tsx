"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  AtSign,
  BookMarked,
  BriefcaseBusiness,
  Building2,
  FileCheck2,
  GraduationCap,
  Landmark,
  MailCheck,
  Store,
} from "lucide-react";

import {
  IdentityStatusCard,
  IdentityTypeLegend,
  IdentityVerificationHero,
  VerificationMethodCard,
} from "@/components/identity-verification-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getAllUsers,
  getCurrentUserId,
  initializeDefaultUsers,
  saveUsers,
  type MockIdentityVerification,
  type MockUser,
} from "@/lib/mock-data";
import {
  isEntityIdentityType,
  type IdentityType,
} from "@/lib/identity-recognition";

type EvidenceType = NonNullable<MockIdentityVerification["evidenceType"]>;

const evidenceOptions: Record<
  IdentityType,
  Array<{ id: EvidenceType; label: string; hint: string }>
> = {
  student: [
    { id: "student_card", label: "学生证", hint: "遮挡完整学号和二维码" },
    { id: "academic_portal", label: "教务系统页面", hint: "遮挡账号和个人编号" },
    { id: "course_schedule", label: "当前学期课表", hint: "遮挡姓名与学号" },
  ],
  alumni: [
    { id: "alumni_record", label: "校友证明", hint: "保留校园关系，遮挡证件号和完整编号" },
  ],
  staff: [
    { id: "staff_record", label: "在职证明", hint: "保留学校与在职关系，遮挡工号等无关信息" },
  ],
  organization: [
    { id: "organization_authorization", label: "组织授权材料", hint: "说明组织主体和负责人关系，不上传成员隐私名单" },
  ],
  institution: [
    { id: "institution_authorization", label: "机构授权材料", hint: "说明机构主体与校园关系，遮挡无关人员信息" },
  ],
  campus_service: [
    { id: "campus_service_qualification", label: "校园服务资质", hint: "说明服务主体与经营关系，遮挡证件号和个人住址" },
  ],
};

const identityOptions = [
  { id: "student", label: "学生", hint: "在读身份", icon: GraduationCap },
  { id: "alumni", label: "校友", hint: "毕业身份", icon: BookMarked },
  { id: "staff", label: "教职工", hint: "在职身份", icon: BriefcaseBusiness },
  { id: "organization", label: "校园组织", hint: "独立主体", icon: Building2 },
  { id: "institution", label: "校园机构", hint: "校内机构或项目", icon: Landmark },
  { id: "campus_service", label: "校园服务商家", hint: "面向同学提供服务", icon: Store },
] satisfies Array<{
  id: IdentityType;
  label: string;
  hint: string;
  icon: typeof GraduationCap;
}>;

function verificationId() {
  return `verification-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function recordLabel(record: MockIdentityVerification) {
  const type = record.type ?? "student";
  const identity =
    type === "alumni"
      ? "校友身份"
      : type === "staff"
        ? "教职工身份"
        : type === "organization"
          ? "校园组织"
          : type === "institution"
            ? "校园机构"
            : type === "campus_service"
              ? "校园服务商家"
          : "学生身份";
  return `${identity} · ${record.method === "campus_email" ? "校园邮箱" : "人工资料审核"}`;
}

export function MockVerificationClient() {
  const localQaVisible =
    process.env.NEXT_PUBLIC_ENABLE_LOCAL_QA === "true";
  initializeDefaultUsers();
  const initial = useMemo(
    () => getAllUsers().find((item) => item.id === getCurrentUserId()),
    [],
  );
  const [user, setUser] = useState<MockUser | undefined>(initial);
  const [identityType, setIdentityType] = useState<IdentityType>("student");
  const [campusEmail, setCampusEmail] = useState("");
  const [code, setCode] = useState("");
  const [testCode, setTestCode] = useState("");
  const [evidenceType, setEvidenceType] = useState<EvidenceType>("student_card");
  const [mockEvidence, setMockEvidence] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [notice, setNotice] = useState("");
  const records = (user?.identityVerifications ?? []).filter(
    (record) => (record.type ?? "student") === identityType,
  );
  const currentRecord = records.at(-1);
  const status =
    (currentRecord?.status === "draft" ? "unverified" : currentRecord?.status) ??
    (identityType === "student"
      ? user?.campusAccessStatus ?? "unverified"
      : "unverified");

  function selectIdentity(next: IdentityType) {
    setIdentityType(next);
    setEvidenceType(evidenceOptions[next][0].id);
    setMockEvidence(false);
    setPrivacyAccepted(false);
    setNotice("");
  }

  function persist(update: (current: MockUser) => MockUser) {
    const users = getAllUsers();
    const nextUsers = users.map((item) =>
      item.id === getCurrentUserId() ? update(item) : item,
    );
    saveUsers(nextUsers);
    setUser(nextUsers.find((item) => item.id === getCurrentUserId()));
  }

  function sendCampusCode() {
    if (!campusEmail.trim().toLowerCase().endsWith("@campus.gdufs.mock")) {
      setNotice("校园邮箱认证暂未开放，请选择人工资料审核。");
      return;
    }
    const nextCode = String(Math.floor(100000 + Math.random() * 900000));
    setTestCode(nextCode);
    setNotice("验证码已发送，请在 10 分钟内完成认证。");
  }

  function verifyCampusEmail() {
    if (!testCode || code !== testCode) {
      setNotice("验证码不正确。");
      return;
    }
    const now = new Date().toISOString();
    persist((current) => ({
      ...current,
      campusEmailVerified: true,
      campusAccessStatus:
        current.campusAccessStatus === "approved" ? "approved" : "pending",
      identityVerifications: [
        ...(current.identityVerifications ?? []).filter(
          (item) => item.method !== "campus_email" || item.status === "approved",
        ),
        {
          id: verificationId(),
          type: "student",
          method: "campus_email",
          campusEmail: campusEmail.trim().toLowerCase(),
          status: "pending",
          submittedAt: now,
          expiresAt: null,
        },
      ],
    }));
    setCode("");
    setNotice("校园邮箱验证成功，身份申请已进入复核；必要时会请你补充脱敏材料。");
  }

  function submitManual() {
    if (!mockEvidence || !privacyAccepted) {
      setNotice("请先添加脱敏材料占位并确认隐私说明。");
      return;
    }
    const now = new Date().toISOString();
    persist((current) => ({
      ...current,
      campusAccessStatus:
        current.campusAccessStatus === "approved" ? "approved" : "pending",
      identityVerifications: [
        ...(current.identityVerifications ?? []).filter(
          (item) =>
            item.method !== "manual_document" ||
            (item.type ?? "student") !== identityType ||
            item.status === "approved",
        ),
        {
          id: verificationId(),
          type: identityType,
          method: "manual_document",
          evidenceType,
          status: "pending",
          submittedAt: now,
          expiresAt: null,
        },
      ],
    }));
    setMockEvidence(false);
    setPrivacyAccepted(false);
    setNotice("人工审核申请已提交。这里只保存原型状态，不保存真实资料。");
  }

  function setPrototypeStatus(next: "approved" | "needs_changes" | "rejected" | "revoked") {
    const now = new Date().toISOString();
    persist((current) => {
      const previous = current.identityVerifications ?? [];
      const manual = [...previous]
        .reverse()
        .find(
          (item) =>
            item.method === "manual_document" &&
            (item.type ?? "student") === identityType,
        );
      const updated: MockIdentityVerification[] = previous.map((item) =>
        item.id === manual?.id
          ? {
              ...item,
              status: next,
              verifiedAt: next === "approved" ? now : item.verifiedAt,
              reviewNote:
                next === "needs_changes" ? "请补充更清晰的脱敏材料。" : item.reviewNote,
            }
          : item,
      );
      return {
        ...current,
        campusAccessStatus:
          next === "approved" || updated.some((item) => item.status === "approved")
            ? "approved"
            : next,
        identityVerifications: updated,
        profile: {
          ...current.profile,
          verified:
            next === "approved" ||
            updated.some((item) => item.status === "approved"),
        },
      };
    });
    setNotice(`认证状态已切换为：${next}`);
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-[560px] px-4 pb-28 pt-3">
      <header className="flex min-h-14 items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="rounded-[12px]">
          <Link href="/me/badges" aria-label="返回身份与成就"><ArrowLeft className="size-5" /></Link>
        </Button>
        <div><h1 className="text-lg font-semibold">校园身份认证</h1><p className="text-xs text-muted-foreground">仅核验校园关系，不收集真实姓名、学号或身份证号</p></div>
      </header>

      <IdentityVerificationHero />
      <IdentityTypeLegend />
      <section className="mt-4">
        <h2 className="text-sm font-bold">选择认证主体</h2>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {identityOptions.map((option) => {
            const Icon = option.icon;
            const active = identityType === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                className={`tap-feedback flex min-h-16 items-center gap-3 rounded-[16px] border px-3 text-left ${active ? "border-primary bg-primary/8" : "border-border/65 bg-card"}`}
                onClick={() => selectIdentity(option.id)}
              >
                <span className={`grid size-9 shrink-0 place-items-center rounded-[12px] ${active ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>
                  <Icon className="size-4" />
                </span>
                <span>
                  <strong className="block text-sm">{option.label}</strong>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">{option.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      {isEntityIdentityType(identityType) ? (
        <div className="mt-3 rounded-[16px] bg-secondary/40 p-4 text-xs leading-5 text-muted-foreground">
          认证通过后仍使用普通账号的主页、发布、关注和私信体验。认证仅核验事实关系，不代表付费权益，也不会额外创建账号或管理权限。
        </div>
      ) : null}
      <IdentityStatusCard status={status} />

      {status === "approved" ? (
        <section className="mt-6">
          <h2 className="font-bold">认证记录</h2>
          <div className="mt-3 grid gap-2">
            {(records.filter((record) => record.status === "approved").length
              ? records.filter((record) => record.status === "approved")
              : [{ id: "legacy", method: "manual_document", status: "approved" } as MockIdentityVerification]
            ).map((record) => (
              <div key={record.id} className="flex items-center justify-between rounded-[16px] bg-card px-4 py-3"><div><p className="text-sm font-semibold">{recordLabel(record)}</p><p className="mt-1 text-xs text-muted-foreground">长期有效</p></div><span className="text-xs font-semibold text-primary">已通过</span></div>
            ))}
          </div>
        </section>
      ) : (
        <section className="mt-6 grid gap-3">
          <div><h2 className="font-bold">选择一种认证方式</h2><p className="mt-1 text-xs text-muted-foreground">任意一种通过即可，社区基础功能不会被锁定</p></div>
          {identityType === "student" ? <VerificationMethodCard title="校园邮箱辅助核验" description="邮箱只作为辅助证据，不会自动授予学生身份；申请仍需复核。" icon={<AtSign className="size-5" />} status="推荐">
            <div className="grid gap-2">
              <Input aria-label="校园邮箱" type="email" value={campusEmail} onChange={(event) => setCampusEmail(event.target.value)} placeholder="请输入校园邮箱" />
              {testCode ? <Input aria-label="校园邮箱验证码" inputMode="numeric" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="输入 6 位验证码" /> : null}
              {localQaVisible && testCode ? <p data-test-campus-code className="rounded-[10px] bg-secondary/55 px-3 py-2 text-xs">QA 验证码：{testCode}</p> : null}
              <div className="grid grid-cols-2 gap-2"><Button type="button" variant="outline" disabled={!campusEmail} onClick={sendCampusCode}><MailCheck className="size-4" />{testCode ? "重新发送" : "发送验证码"}</Button><Button type="button" disabled={!testCode || code.length !== 6} onClick={verifyCampusEmail}>提交辅助核验</Button></div>
            </div>
          </VerificationMethodCard> : null}

          <VerificationMethodCard title="人工资料审核" description="这里只记录脱敏材料占位，不读取或保存真实证件图片。" icon={<FileCheck2 className="size-5" />} status={status === "pending" ? "审核中" : undefined}>
            <div className="grid gap-2">
              {evidenceOptions[identityType].map((option) => <button key={option.id} type="button" aria-pressed={evidenceType === option.id} className={`tap-feedback min-h-12 rounded-[14px] border p-3 text-left ${evidenceType === option.id ? "border-primary bg-primary/8" : "border-border/70 bg-background"}`} onClick={() => setEvidenceType(option.id)}><span className="block text-sm font-semibold">{option.label}</span><span className="mt-1 block text-xs text-muted-foreground">{option.hint}</span></button>)}
              <Button type="button" variant="outline" onClick={() => setMockEvidence((value) => !value)}>{mockEvidence ? "已选择认证材料" : "选择认证材料"}</Button>
              <label className="flex cursor-pointer items-start gap-3 rounded-[14px] bg-secondary/35 p-3 text-xs leading-5"><input type="checkbox" checked={privacyAccepted} className="mt-1 size-4 accent-[hsl(var(--primary))]" onChange={(event) => setPrivacyAccepted(event.target.checked)} /><span>我已遮挡材料中的姓名、完整编号、二维码和住址等无关信息；审核结束后原图会按规则删除。</span></label>
              <Button type="button" className="min-h-12" disabled={!mockEvidence || !privacyAccepted || status === "pending"} onClick={submitManual}>{status === "pending" ? "审核中" : "提交人工审核"}</Button>
            </div>
          </VerificationMethodCard>
        </section>
      )}

      {localQaVisible ? <details className="mt-5 rounded-[16px] bg-secondary/35 p-4 text-xs">
        <summary className="cursor-pointer font-semibold">本地原型测试工具</summary>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button type="button" size="sm" onClick={() => setPrototypeStatus("approved")}>模拟通过</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setPrototypeStatus("needs_changes")}>模拟补材料</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setPrototypeStatus("rejected")}>模拟未通过</Button>
          <Button type="button" size="sm" variant="destructive" onClick={() => setPrototypeStatus("revoked")}>模拟撤销</Button>
        </div>
      </details> : null}
      {notice ? <p role="status" className="mt-4 rounded-[13px] bg-primary/10 p-3 text-sm text-primary">{notice}</p> : null}
    </main>
  );
}
