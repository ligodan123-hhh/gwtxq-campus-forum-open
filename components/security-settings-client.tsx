"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ChevronRight, Database } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthService } from "@/lib/auth-service";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { useQuery } from "@tanstack/react-query";

export function SecuritySettingsClient() {
  const databaseBackend = useDatabaseBackend();
  const account = AuthService.currentAccount();
  const session = useQuery({ queryKey: ["session"], queryFn: () => apiRequest<{ user?: { email: string; campusEmailVerified: boolean; emailVerified: boolean } }>("/api/auth/session"), enabled: databaseBackend });
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [notice, setNotice] = useState("");

  async function submit() {
    if (newPassword.length < (databaseBackend ? 8 : 6) || newPassword !== confirm) {
      setNotice(newPassword !== confirm ? "两次输入的新密码不一致。" : databaseBackend ? "新密码至少需要 8 位。" : "新密码至少需要 6 位。");
      return;
    }
    if (databaseBackend) {
      try { await apiRequest("/api/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword: oldPassword, newPassword }) }); setNotice("密码已更新。"); }
      catch (caught) { setNotice((caught as ApiClientError).message); }
      return;
    }
    setNotice(await AuthService.changePassword(oldPassword, newPassword) ? "密码已更新。" : "当前密码不正确。");
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[520px] px-4 pb-24 pt-3">
      <header className="flex min-h-12 items-center gap-2"><Button asChild variant="ghost" size="icon" className="rounded-[12px]"><Link href="/settings"><ArrowLeft className="size-5" /></Link></Button><h1 className="text-lg font-semibold">账号与安全</h1></header>
      <section className="theme-card mt-4 grid gap-4 rounded-[22px] p-4">
        <div><p className="text-xs text-muted-foreground">登录邮箱</p><p className="mt-1 text-sm font-semibold">{databaseBackend ? session.data?.user?.email ?? "正在读取" : account?.email ?? "暂未绑定邮箱"}</p><p className="mt-1 text-xs text-muted-foreground">{(databaseBackend ? session.data?.user?.emailVerified : account?.emailVerified) ? "邮箱已验证，仅用于登录和账号安全；校园身份需另行人工审核" : "邮箱待验证"}</p></div>
        <div className="h-px bg-border/60" />
        <label className="grid gap-1.5 text-sm font-medium" htmlFor="old-password">当前密码<Input id="old-password" type="password" value={oldPassword} onChange={(event) => setOldPassword(event.target.value)} /></label>
        <label className="grid gap-1.5 text-sm font-medium" htmlFor="new-password">新密码<Input id="new-password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
        <label className="grid gap-1.5 text-sm font-medium" htmlFor="confirm-password">确认新密码<Input id="confirm-password" type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>
        <Button type="button" className="h-12 rounded-[14px]" onClick={() => void submit()}>修改密码</Button>
        {notice ? <p role="status" className="text-sm text-muted-foreground">{notice}</p> : null}
        <p className="text-xs leading-5 text-muted-foreground">请使用独立且不易猜测的密码，不要向任何人透露验证码或登录信息。</p>
      </section>
      <Button asChild variant="outline" className="mt-4 min-h-14 w-full justify-between rounded-[16px] px-4">
        <Link href="/settings/security/data-requests"><span className="flex items-center gap-3"><Database className="size-5 text-primary" /><span className="text-left"><strong className="block text-sm">我的数据与账号注销</strong><span className="block text-xs font-normal text-muted-foreground">下载数据、申请注销与查看状态</span></span></span><ChevronRight className="size-4 text-muted-foreground" /></Link>
      </Button>
    </div>
  );
}
