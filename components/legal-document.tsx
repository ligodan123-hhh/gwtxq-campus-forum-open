import Link from "next/link";

import { BrandLockup } from "@/components/brand-lockup";
import { Button } from "@/components/ui/button";
import { legalOwnerFacts } from "@/lib/legal";

export function LegalDocument({
  eyebrow,
  title,
  summary,
  version,
  sections,
}: {
  eyebrow: string;
  title: string;
  summary: string;
  version: string;
  sections: Array<{ title: string; paragraphs: string[] }>;
}) {
  const owner = legalOwnerFacts();
  return (
    <main className="mx-auto min-h-dvh w-full max-w-[760px] px-4 pb-32 pt-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/settings">返回设置</Link></Button>
      <header className="mt-5 border-b border-border/60 pb-6">
        <BrandLockup className="mb-5" />
        <p className="text-xs font-semibold text-primary">{eyebrow}</p>
        <h1 className="mt-2 text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">{summary}</p>
        <p className="mt-3 text-xs text-muted-foreground">框架版本：{version}</p>
      </header>
      <article className="grid gap-5 py-6">
        {sections.map((section) => (
          <section key={section.title} className="rounded-[18px] border border-border/60 bg-card p-4">
            <h2 className="font-bold">{section.title}</h2>
            {section.paragraphs.map((paragraph) => <p key={paragraph} className="mt-2 text-sm leading-7 text-muted-foreground">{paragraph}</p>)}
          </section>
        ))}
        <section className="rounded-[18px] border border-primary/20 bg-primary/5 p-4">
          <h2 className="font-bold">运营者与联系</h2>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">运营者：{owner.operatorName ?? "校园同学圈项目运营者"}</p>
          <p className="text-sm leading-7 text-muted-foreground">联系邮箱：{owner.contactEmail ?? "公开测试开放前在本页公布"}</p>
          <p className="text-sm leading-7 text-muted-foreground">投诉与安全反馈：{owner.complaintChannel ?? "可先通过站内举报与社区安全中心提交"}</p>
          {owner.serviceRegion ? <p className="text-sm leading-7 text-muted-foreground">服务地区：{owner.serviceRegion}</p> : null}
        </section>
      </article>
      <nav aria-label="相关政策" className="flex flex-wrap gap-2 text-sm"><Link className="text-primary hover:underline" href="/terms" prefetch={false}>用户协议</Link><Link className="text-primary hover:underline" href="/privacy" prefetch={false}>隐私政策</Link><Link className="text-primary hover:underline" href="/community-guidelines" prefetch={false}>社区规范</Link><Link className="text-primary hover:underline" href="/minor-notice" prefetch={false}>未成年人说明</Link><Link className="text-primary hover:underline" href="/data-requests" prefetch={false}>数据请求说明</Link></nav>
    </main>
  );
}
