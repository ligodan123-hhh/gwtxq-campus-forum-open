"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Copy, KeyRound, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiClientError, apiRequest } from "@/lib/api-client";

export function StaffMfaSecurityClient() {
  const [codes, setCodes] = useState<string[] | null>(null);
  const [notice, setNotice] = useState("");
  const status = useQuery({ queryKey: ["admin", "mfa", "status"], queryFn: () => apiRequest<{ enrolled: boolean; enrolledAt: string | null; recoveryCodesRemaining: number; sessionMfaVerifiedAt: string | null }>("/api/admin/auth/mfa/status") });
  const regenerate = useMutation({
    mutationFn: () => apiRequest<{ recoveryCodes: string[] }>("/api/admin/auth/mfa/recovery", { method: "POST" }),
    onSuccess: async (result) => { setCodes(result.recoveryCodes); setNotice("旧恢复码已全部失效。新恢复码只显示这一次。" ); await status.refetch(); },
    onError: (error) => setNotice(error instanceof ApiClientError ? error.message : "恢复码生成失败。"),
  });
  return (
    <main className="mx-auto min-h-dvh max-w-[680px] px-4 py-6 text-slate-950">
      <Button asChild variant="ghost" className="-ml-2"><Link href="/admin"><ArrowLeft className="size-4" />返回后台</Link></Button>
      <section className="mt-4 rounded-[20px] border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <span className="grid size-12 place-items-center rounded-[14px] bg-cyan-100 text-cyan-800"><ShieldCheck className="size-6" /></span>
        <h1 className="mt-5 text-2xl font-bold">后台账号安全</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">MFA 对所有有效后台账号强制启用。生产环境不允许直接关闭 MFA；遗失验证器时使用恢复码或由另一位创始人执行受保护重置。</p>
        <div className="mt-5 grid gap-3 rounded-[16px] bg-slate-50 p-4 text-sm sm:grid-cols-2"><p><span className="block text-xs text-slate-500">绑定状态</span><strong>{status.data?.enrolled ? "已启用" : "读取中"}</strong></p><p><span className="block text-xs text-slate-500">可用恢复码</span><strong>{status.data?.recoveryCodesRemaining ?? "—"} 条</strong></p><p><span className="block text-xs text-slate-500">本次 MFA 确认</span><strong>{status.data?.sessionMfaVerifiedAt ? new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" }).format(new Date(status.data.sessionMfaVerifiedAt)) : "—"}</strong></p></div>
        <p className="mt-4 text-sm leading-6 text-slate-500">当前登录会话持续复用首次 MFA 验证，无需重复输入密码或验证码。重新生成恢复码会立即使旧恢复码失效。</p>
        <div className="mt-5"><Button type="button" className="min-h-12" disabled={regenerate.isPending} onClick={() => regenerate.mutate()}><KeyRound className="size-4" />重新生成恢复码</Button></div>
        {notice ? <p role="status" className="mt-4 rounded-[12px] bg-slate-100 p-3 text-sm leading-6">{notice}</p> : null}
        {codes ? <div className="mt-4"><div className="grid grid-cols-2 gap-2 rounded-[14px] bg-slate-950 p-4 font-mono text-sm text-white">{codes.map((code) => <span key={code}>{code}</span>)}</div><Button type="button" variant="outline" className="mt-3 min-h-11 w-full" onClick={() => void navigator.clipboard.writeText(codes.join("\n"))}><Copy className="size-4" />复制新恢复码</Button></div> : null}
      </section>
    </main>
  );
}
