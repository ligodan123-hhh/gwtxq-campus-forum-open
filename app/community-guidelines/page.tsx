import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { getCurrentCommunityGuidelines } from "@/lib/server/platform-policies";

export const metadata: Metadata = {
  title: "社区规范 - 校园同学圈",
};

export default async function CommunityGuidelinesPage() {
  const policy = isDatabaseConfigured()
    ? await getCurrentCommunityGuidelines()
    : null;
  return (
    <main className="mx-auto min-h-dvh w-full max-w-[760px] px-4 pb-32 pt-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href="/settings">返回设置</Link>
      </Button>
      <header className="mt-5 border-b border-border/60 pb-6">
        <p className="text-xs font-semibold text-primary">校园同学圈</p>
        <h1 className="mt-2 text-2xl font-bold">
          {policy?.title ?? "社区规范"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {policy?.summary ??
            "正式社区规范仍在审核完善中。请保持真实、友善和安全的校园交流。"}
        </p>
        {policy ? (
          <p className="mt-3 text-xs text-muted-foreground">
            版本 {policy.version} ·{" "}
            {policy.publishedAt
              ? new Intl.DateTimeFormat("zh-CN", {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                }).format(policy.publishedAt)
              : "尚未发布"}
          </p>
        ) : null}
      </header>
      <article className="whitespace-pre-wrap py-6 text-[15px] leading-8 text-foreground">
        {policy?.content ??
          "1. 尊重他人，不发布骚扰、歧视或威胁内容。\n\n2. 不冒用他人身份，不公开他人的敏感个人信息。\n\n3. 二手、跑腿等协作应在校内公共区域沟通，平台不提供支付担保。\n\n4. 发现违规内容可使用举报入口，平台会保留处理与申诉记录。"}
      </article>
    </main>
  );
}
