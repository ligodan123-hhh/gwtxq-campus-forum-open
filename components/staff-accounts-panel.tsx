"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  KeyRound,
  LoaderCircle,
  LogOut,
  ShieldCheck,
  ShieldOff,
  UserPlus,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, apiRequest } from "@/lib/api-client";

type StaffAccountRow = {
  id: string;
  email: string;
  displayName: string;
  role: "owner" | "reviewer";
  status: "active" | "disabled" | "pending_activation";
  requiresPasswordReset: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const MANAGE_REASON = "创始人后台账号管理：在治理人员面板直接执行";

function errorMessage(error: unknown) {
  return error instanceof ApiClientError
    ? error.message
    : "操作失败，请稍后重试。";
}

function idempotencyKey(prefix: string) {
  return `${prefix}:${crypto.randomUUID()}`;
}

function generateTemporaryPassword() {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, (value) => alphabet[value % alphabet.length]).join("");
}

function dateTime(value: string | null) {
  if (!value) return "尚未登录";
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function StaffAccountsPanel({ canManage }: { canManage: boolean }) {
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<StaffAccountRow["role"]>("reviewer");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [notice, setNotice] = useState("");

  const accounts = useQuery({
    queryKey: ["admin", "staff-accounts"],
    queryFn: () => apiRequest<StaffAccountRow[]>("/api/admin/staff-accounts"),
    enabled: canManage,
  });

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest<{ id: string; replayed: boolean }>(
        "/api/admin/staff-accounts",
        { method: "POST", body: JSON.stringify(body) },
      ),
    onSuccess: async (_data, variables) => {
      if (variables.action === "create") {
        setEmail("");
        setDisplayName("");
        setTemporaryPassword("");
        setNotice("已创建治理人员账号。请把临时密码单独发给对方，首次登录必须修改。");
      } else {
        setNotice("已更新，权限与会话状态已写入审计日志。");
      }
      await accounts.refetch();
    },
    onError: (error) => setNotice(errorMessage(error)),
  });

  if (!canManage) {
    return (
      <section className="rounded-[16px] border border-border/60 bg-card p-5">
        <h1 className="text-lg font-bold">治理人员账号</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          只有创始人可以新增、停用或调整治理人员账号。审核员账号与社区用户完全分离。
        </p>
      </section>
    );
  }

  const runUpdate = (
    account: StaffAccountRow,
    patch: Record<string, unknown>,
  ) => {
    setNotice("");
    mutation.mutate({
      action: "update",
      id: account.id,
      ...patch,
      reason: MANAGE_REASON,
      idempotencyKey: idempotencyKey(`staff:${account.id}`),
    });
  };

  const resetPassword = (account: StaffAccountRow) => {
    if (!window.confirm(`重置 ${account.displayName} 的后台密码？对方会被立即登出。`))
      return;
    const nextPassword = generateTemporaryPassword();
    setNotice(
      `已重置 ${account.displayName} 的密码，临时密码：${nextPassword}（只显示这一次，请立刻发给对方）。`,
    );
    runUpdate(account, { temporaryPassword: nextPassword });
  };

  return (
    <div className="space-y-5">
      <section className="rounded-[18px] border border-border/60 bg-card p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-primary/10 text-primary">
            <UserPlus className="size-5" />
          </span>
          <div>
            <p className="text-xs font-semibold text-primary">独立权限体系</p>
            <h1 className="mt-1 text-lg font-bold">治理人员账号管理</h1>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              账号不会创建社区主页。登录需要密码 + 双重验证（MFA），登录状态 30 天有效；只要在用就会自动续期，日常管理不再重复验证。
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-2">
          <label className="grid gap-1.5 text-xs font-semibold">
            工作邮箱
            <Input
              type="email"
              value={email}
              placeholder="reviewer@example.com"
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold">
            显示名称
            <Input
              value={displayName}
              placeholder="内容审核组"
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold">
            后台角色
            <select
              className="min-h-11 rounded-md border border-input bg-background px-3 text-sm"
              value={role}
              onChange={(event) =>
                setRole(event.target.value as StaffAccountRow["role"])
              }
            >
              <option value="reviewer">审核员</option>
              <option value="owner">创始人</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-semibold">
            临时密码
            <span className="flex gap-2">
              <Input
                type="text"
                value={temporaryPassword}
                placeholder="至少 12 位，包含字母和数字"
                onChange={(event) => setTemporaryPassword(event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0"
                onClick={() => setTemporaryPassword(generateTemporaryPassword())}
              >
                生成
              </Button>
            </span>
          </label>
        </div>
        <Button
          type="button"
          className="mt-4 min-h-11"
          disabled={
            !email.trim() ||
            displayName.trim().length < 2 ||
            temporaryPassword.length < 12 ||
            mutation.isPending
          }
          onClick={() => {
            setNotice("");
            mutation.mutate({
              action: "create",
              email: email.trim().toLowerCase(),
              displayName: displayName.trim(),
              role,
              temporaryPassword,
              reason: MANAGE_REASON,
              idempotencyKey: idempotencyKey("staff:create"),
            });
          }}
        >
          创建治理人员账号
        </Button>
        {notice ? (
          <p role="status" className="mt-3 break-words text-sm text-primary">
            {notice}
          </p>
        ) : null}
      </section>

      <section className="overflow-hidden rounded-[18px] border border-border/60 bg-card">
        <div className="border-b border-border/60 px-5 py-4">
          <h2 className="font-bold">现有治理人员账号</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            最后一个有效创始人账号受系统保护，不能停用或降级。所有操作立即生效并写入审计日志。
          </p>
        </div>
        {accounts.isLoading ? (
          <LoaderCircle className="mx-auto my-10 size-5 animate-spin text-primary" />
        ) : accounts.data?.length ? (
          <div className="divide-y divide-border/55">
            {accounts.data.map((account) => (
              <article key={account.id} className="p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <span
                    className={`grid size-11 shrink-0 place-items-center rounded-[13px] ${
                      account.status === "active"
                        ? "bg-primary/10 text-primary"
                        : "bg-secondary text-muted-foreground"
                    }`}
                  >
                    {account.status === "active" ? (
                      <ShieldCheck className="size-5" />
                    ) : (
                      <ShieldOff className="size-5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">
                      {account.displayName}
                    </strong>
                    <span className="block truncate text-xs text-muted-foreground">
                      {account.email}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {account.role === "owner" ? "创始人" : "审核员"} ·{" "}
                      {account.status === "active"
                        ? "有效"
                        : account.status === "disabled"
                          ? "已停用"
                          : "待激活"}
                      {account.requiresPasswordReset ? " · 待修改临时密码" : ""}
                    </span>
                    <span className="mt-1 block text-[11px] text-muted-foreground">
                      最近登录：{dateTime(account.lastLoginAt)}
                    </span>
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 sm:pl-14">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-10"
                    disabled={mutation.isPending}
                    onClick={() =>
                      runUpdate(account, {
                        role: account.role === "owner" ? "reviewer" : "owner",
                      })
                    }
                  >
                    {account.role === "owner" ? "改为审核员" : "改为创始人"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-10"
                    disabled={mutation.isPending}
                    onClick={() => resetPassword(account)}
                  >
                    <KeyRound className="mr-1 size-4" />重置密码
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-10"
                    disabled={mutation.isPending}
                    onClick={() => {
                      if (
                        !window.confirm(
                          `重置 ${account.displayName} 的双重验证（MFA）？对方下次登录需要重新绑定。`,
                        )
                      )
                        return;
                      runUpdate(account, { resetMfa: true });
                    }}
                  >
                    <ShieldCheck className="mr-1 size-4" />重置 MFA
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-10"
                    disabled={mutation.isPending}
                    onClick={() => {
                      if (
                        !window.confirm(
                          `让 ${account.displayName} 的所有设备退出登录？对方需要重新登录（含 MFA）。`,
                        )
                      )
                        return;
                      runUpdate(account, { revokeSessions: true });
                    }}
                  >
                    <LogOut className="mr-1 size-4" />退出所有设备
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={account.status === "active" ? "destructive" : "default"}
                    className="min-h-10"
                    disabled={mutation.isPending}
                    onClick={() => {
                      const disabling = account.status === "active";
                      if (
                        disabling &&
                        !window.confirm(`停用 ${account.displayName}？对方会立即失去后台权限。`)
                      )
                        return;
                      runUpdate(account, {
                        status: disabling ? "disabled" : "active",
                      });
                    }}
                  >
                    {account.status === "active" ? "停用账号" : "恢复账号"}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="p-8 text-center text-sm text-muted-foreground">
            暂无治理人员账号。
          </p>
        )}
      </section>
    </div>
  );
}