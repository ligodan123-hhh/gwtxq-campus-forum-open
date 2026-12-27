import { cn } from "@/lib/utils";

export type PageSkeletonVariant =
  | "feed"
  | "profile"
  | "messages"
  | "detail"
  | "form"
  | "grid"
  | "admin";

function Bone({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("skeleton-shimmer block rounded-[12px]", className)}
    />
  );
}

function FeedSkeleton() {
  return (
    <div className="space-y-3">
      <div className="flex h-11 items-end justify-around border-b border-border/45 pb-2">
        {["w-12", "w-12", "w-12"].map((width, index) => (
          <Bone key={index} className={cn("h-4", width)} />
        ))}
      </div>
      <Bone className="h-11 w-full" />
      {[0, 1, 2].map((item) => (
        <article key={item} className="rounded-[18px] border border-border/45 bg-card p-4">
          <div className="flex gap-3"><Bone className="size-10 shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Bone className="h-4 w-2/5" /><Bone className="h-3 w-3/5" /></div></div>
          <div className="mt-4 space-y-2"><Bone className="h-4 w-full" /><Bone className="h-4 w-4/5" /></div>
          <Bone className="mt-4 aspect-[16/9] w-full rounded-[16px]" />
          <div className="mt-4 flex justify-between">{[0, 1, 2, 3].map((key) => <Bone key={key} className="h-6 w-12" />)}</div>
        </article>
      ))}
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="-mx-4 -mt-2 sm:-mx-5">
      <div className="flex h-[52px] items-center justify-center border-b border-border/45"><Bone className="h-4 w-28" /></div>
      <Bone className="h-[156px] w-full rounded-none" />
      <div className="px-4 pb-5 sm:px-5"><div className="-mt-11 flex items-end justify-between"><Bone className="size-[88px] rounded-full ring-4 ring-background" /><Bone className="h-10 w-24" /></div><div className="mt-4 space-y-2"><Bone className="h-6 w-36" /><Bone className="h-3 w-24" /><Bone className="h-4 w-3/4" /><Bone className="h-4 w-1/2" /></div><div className="mt-5 grid grid-cols-3 gap-4">{[0, 1, 2].map((key) => <div key={key} className="space-y-2"><Bone className="mx-auto h-5 w-10" /><Bone className="mx-auto h-3 w-12" /></div>)}</div></div>
      <div className="border-t border-border/45 px-4 py-4"><div className="grid grid-cols-2 gap-2"><Bone className="h-16 w-full" /><Bone className="h-16 w-full" /></div><Bone className="mt-4 h-11 w-full" /></div>
    </div>
  );
}

function MessagesSkeleton() {
  return (
    <div><div className="flex h-14 items-center justify-between border-b border-border/45"><Bone className="h-6 w-20" /><Bone className="size-9" /></div><div className="grid grid-cols-3 gap-3 border-b border-border/45 py-3">{[0, 1, 2].map((key) => <Bone key={key} className="mx-auto h-4 w-14" />)}</div><Bone className="my-3 h-11 w-full" /><div className="divide-y divide-border/45">{[0, 1, 2, 3, 4, 5].map((key) => <div key={key} className="flex min-h-[72px] items-center gap-3 py-3"><Bone className="size-12 shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Bone className="h-4 w-1/3" /><Bone className="h-3 w-3/4" /></div><Bone className="h-3 w-10" /></div>)}</div></div>
  );
}

function DetailSkeleton() {
  return (
    <div className="-mx-4 -mt-2 sm:-mx-5">
      <div className="flex h-[52px] items-center gap-3 border-b border-border/45 px-4 sm:px-5">
        <Bone className="size-10 shrink-0 rounded-full" />
        <Bone className="h-5 w-24" />
      </div>
      <article className="px-4 py-4 sm:px-5">
        <div className="flex items-center gap-3">
          <Bone className="size-12 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Bone className="h-4 w-32" />
            <Bone className="h-3 w-24" />
          </div>
        </div>
        <div className="mt-5 space-y-2">
          <Bone className="h-6 w-4/5" />
          <Bone className="h-4 w-full" />
          <Bone className="h-4 w-5/6" />
        </div>
        <Bone className="mt-4 aspect-[16/10] w-full rounded-[18px]" />
        <div className="mt-4 grid grid-cols-4 border-y border-border/45 py-3">
          {[0, 1, 2, 3].map((key) => (
            <Bone key={key} className="mx-auto h-5 w-10" />
          ))}
        </div>
      </article>
      <div className="border-t border-border/45 px-4 py-5 sm:px-5">
        <Bone className="h-5 w-16" />
        {[0, 1].map((key) => (
          <div key={key} className="mt-4 flex gap-3">
            <Bone className="size-9 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Bone className="h-3 w-24" />
              <Bone className="h-4 w-4/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function FormSkeleton() {
  return <div><div className="flex h-14 items-center gap-3 border-b border-border/45"><Bone className="size-10" /><Bone className="h-5 w-28" /></div><div className="space-y-5 py-5">{[0, 1, 2, 3, 4].map((key) => <div key={key} className="space-y-2"><Bone className="h-3 w-20" /><Bone className={cn("w-full", key === 1 ? "h-28" : "h-11")} /></div>)}<Bone className="h-12 w-full rounded-[16px]" /></div></div>;
}

function GridSkeleton() {
  return <div><div className="flex h-14 items-center justify-between"><Bone className="h-6 w-28" /><Bone className="size-10" /></div><div className="grid grid-cols-2 gap-3 py-4">{[0, 1, 2, 3, 4, 5].map((key) => <div key={key} className="rounded-[18px] border border-border/45 p-3"><Bone className="aspect-square w-full rounded-[15px]" /><Bone className="mt-3 h-4 w-4/5" /><Bone className="mt-2 h-3 w-1/2" /></div>)}</div></div>;
}

function AdminSkeleton() {
  return <div className="min-h-dvh bg-slate-50 p-5 sm:p-8"><div className="mx-auto max-w-6xl"><div className="space-y-2"><Bone className="h-4 w-24" /><Bone className="h-8 w-56" /><Bone className="h-4 w-2/3" /></div><div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((key) => <div key={key} className="rounded-[18px] border border-slate-200 bg-white p-5"><Bone className="size-10" /><Bone className="mt-5 h-7 w-20" /><Bone className="mt-2 h-3 w-28" /></div>)}</div><div className="mt-6 rounded-[20px] border border-slate-200 bg-white p-5"><Bone className="h-5 w-32" />{[0, 1, 2, 3].map((key) => <Bone key={key} className="mt-4 h-12 w-full" />)}</div></div></div>;
}

export function PageSkeleton({
  variant = "form",
  label = "页面正在加载",
}: {
  variant?: PageSkeletonVariant;
  label?: string;
}) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {variant === "feed" ? <FeedSkeleton /> : variant === "profile" ? <ProfileSkeleton /> : variant === "messages" ? <MessagesSkeleton /> : variant === "grid" ? <GridSkeleton /> : variant === "admin" ? <AdminSkeleton /> : variant === "detail" ? <DetailSkeleton /> : <FormSkeleton />}
    </div>
  );
}
