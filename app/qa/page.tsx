import Link from "next/link";
import { notFound } from "next/navigation";

import {
  LOCAL_TEST_COMMUNITY_ACCOUNTS,
  LOCAL_TEST_STAFF_ACCOUNTS,
} from "@/lib/local-test-accounts";
import { isMockCommerceEnabled } from "@/lib/server/commerce";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { isLocalQaModeEnabled } from "@/lib/server/local-qa";

export const dynamic = "force-dynamic";

export default function LocalQaPage() {
  if (!isLocalQaModeEnabled()) notFound();

  const hasSeedPassword = Boolean(process.env.LOCAL_SEED_PASSWORD);
  const diagnostics = [
    ["应用环境", process.env.APP_ENV || "未配置"],
    ["数据模式", process.env.APP_DATA_MODE || "未配置"],
    ["数据库", isDatabaseConfigured() ? "已配置" : "未配置"],
    ["模拟开通", isMockCommerceEnabled() ? "可用" : "关闭"],
  ];

  return (
    <main className="mx-auto min-h-dvh w-full max-w-[920px] px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
            Local QA only
          </p>
          <h1 className="mt-2 text-2xl font-black">校园同学圈验收入口</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            此页面不进入产品导航，生产构建和未显式启用的环境均返回 404。
          </p>
        </div>
        <Link className="inline-flex min-h-11 items-center rounded-xl border border-border px-4 text-sm font-semibold" href="/">
          返回网站
        </Link>
      </div>

      <section className="mt-7 grid gap-3 sm:grid-cols-4">
        {diagnostics.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-2 font-bold">{value}</p>
          </div>
        ))}
      </section>

      <section className="mt-7 rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-black">本地固定账号</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              社区账号与后台账号相互独立，仅用于本机权限验收。
            </p>
          </div>
          <p className="rounded-lg bg-secondary px-3 py-2 text-xs">
            测试口令{hasSeedPassword ? "已配置" : "未配置"}
          </p>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="table-modern w-full min-w-[620px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr><th className="pb-2">角色</th><th className="pb-2">昵称</th><th className="pb-2">邮箱</th><th className="pb-2">主页</th></tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {LOCAL_TEST_COMMUNITY_ACCOUNTS.map((account) => (
                <tr key={account.id}>
                  <td className="py-3 font-semibold">{account.roleLabel}</td>
                  <td className="py-3">{account.nickname}</td>
                  <td className="py-3 font-mono text-xs">{account.email}</td>
                  <td className="py-3"><Link className="text-primary underline-offset-4 hover:underline" href={`/profile/${account.id}`}>查看</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 border-t border-border/60 pt-5">
          <h3 className="text-sm font-black">独立后台账号</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            仅能从后台登录，不创建社区主页，也不能发布或私信。
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="table-modern w-full min-w-[520px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr><th className="pb-2">角色</th><th className="pb-2">显示名</th><th className="pb-2">邮箱</th><th className="pb-2">入口</th></tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {LOCAL_TEST_STAFF_ACCOUNTS.map((account) => (
                  <tr key={account.id}>
                    <td className="py-3 font-semibold">{account.roleLabel}</td>
                    <td className="py-3">{account.displayName}</td>
                    <td className="py-3 font-mono text-xs">{account.email}</td>
                    <td className="py-3"><Link className="text-primary underline-offset-4 hover:underline" href="/admin/login">后台登录</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="mt-7 grid gap-3 sm:grid-cols-3">
        <Link className="rounded-2xl border border-border bg-card p-4 font-bold hover:border-primary/45" href="/me/premium?qa=1">个人 Plus 模拟开通</Link>
        <Link className="rounded-2xl border border-border bg-card p-4 font-bold hover:border-primary/45" href="/me/orders?qa=1">模拟订单记录</Link>
        <Link className="rounded-2xl border border-border bg-card p-4 font-bold hover:border-primary/45" href="/admin">平台治理后台</Link>
      </section>
    </main>
  );
}
