import { PageSkeleton } from "@/components/page-skeleton";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[520px] lg:py-2">
      <PageSkeleton variant="feed" label="动态正在加载" />
    </div>
  );
}
