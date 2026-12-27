import Link from "next/link";

import { Button } from "@/components/ui/button";
import { MobileShell } from "@/components/mobile-shell";

/**
 * 已注销账号的公开主页：账号资料已匿名化，这里只保留一条状态说明，
 * 不再渲染个人资料、关注关系或统计数字。内容本身仍按保留策略留在信息流里。
 */
export function DeletedProfileNotice() {
  return (
    <MobileShell>
      <div className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col items-center justify-center px-6 pb-24 text-center">
        <div className="grid size-16 place-items-center rounded-full bg-secondary text-2xl text-muted-foreground">匿</div>
        <h1 className="mt-4 text-lg font-semibold">该用户已注销</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          这个账号已经注销，个人资料已删除。曾经发布的内容仍保留在社区里，作者显示为「已注销用户」。
        </p>
        <Button asChild variant="outline" className="mt-6 min-h-11 rounded-[14px] px-5">
          <Link href="/">返回首页</Link>
        </Button>
      </div>
    </MobileShell>
  );
}