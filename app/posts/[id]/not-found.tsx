import { FileQuestion } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function PostNotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-muted">
        <FileQuestion className="size-8 text-muted-foreground" />
      </div>
      <h2 className="text-lg font-bold">帖子不存在</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        这条内容可能已被删除，或者链接地址有误。
      </p>
      <Button asChild className="rounded-full">
        <Link href="/">返回首页</Link>
      </Button>
    </div>
  );
}
