"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";

import { MobileShell } from "@/components/mobile-shell";
import { Button } from "@/components/ui/button";

export function CanonicalCircleRedirect({ slug, label }: { slug: string; label: string }) {
  const router = useRouter();
  const href = `/circles/${slug}`;

  useEffect(() => {
    router.replace(href);
  }, [href, router]);

  return (
    <MobileShell>
      <section className="theme-card grid min-h-[240px] place-items-center rounded-[20px] p-6 text-center">
        <div>
          <p className="text-lg font-semibold">正在前往{label}</p>
          <p className="mt-2 text-sm text-muted-foreground">内容、发布和互动已经统一到功能圈。</p>
          <Button asChild className="mt-5 rounded-[12px]">
            <Link href={href}>
              立即进入
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </section>
    </MobileShell>
  );
}
