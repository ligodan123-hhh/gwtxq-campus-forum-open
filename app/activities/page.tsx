import Link from "next/link";
import { CalendarPlus } from "lucide-react";

import {
  ActivityCard,
  EmptyActivities,
  type ActivityCardItem,
} from "@/components/activities-list";
import { Button } from "@/components/ui/button";
import { listActivities, loadActivityViewerAccess, resolveActivityPhase } from "@/lib/server/activities";
import { requireVerifiedAccountOrRedirect } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "upcoming", label: "近期活动" },
  { id: "mine", label: "我报名的" },
  { id: "organized", label: "我发起的" },
] as const;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export const dynamic = "force-dynamic";

export default async function ActivitiesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const viewer = await requireVerifiedAccountOrRedirect("/activities");
  const params = await searchParams;
  const filterParam = first(params.filter) ?? "upcoming";
  const filter =
    filterParam === "mine" || filterParam === "organized"
      ? filterParam
      : "upcoming";

  const db = getDatabase();
  const access = await loadActivityViewerAccess(db, viewer.user.id);
  const { items } = await listActivities(db, {
    access,
    filter,
    limit: 30,
  });

  const now = new Date();
  const cards: ActivityCardItem[] = items.map((item) => ({
    id: item.id,
    title: item.title,
    summary: item.summary,
    category: item.category,
    mode: item.mode,
    locationName: item.locationName,
    startAt: item.startAt,
    endAt: item.endAt,
    capacity: item.capacity,
    signupCount: item.signupCount,
    viewerStatus: item.viewerStatus,
    phase: resolveActivityPhase(item, now),
  }));

  return (
    <main className="mx-auto min-h-screen w-full max-w-[680px] px-4 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] pt-4 sm:px-5 sm:pt-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">校园活动</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            同校同学的线下聚会、运动、学习和志愿活动。
          </p>
        </div>
        <Button asChild className="min-h-11 rounded-full px-4">
          <Link href="/activities/new">
            <CalendarPlus className="size-4" />
            发起活动
          </Link>
        </Button>
      </header>

      <nav className="mt-4 flex gap-1.5 overflow-x-auto pb-1">
        {TABS.map((tab) => (
          <Link
            key={tab.id}
            href={`/activities?filter=${tab.id}`}
            aria-current={filter === tab.id ? "page" : undefined}
            className={cn(
              "grid min-h-10 shrink-0 place-items-center rounded-full px-3.5 text-xs font-semibold",
              filter === tab.id
                ? "bg-foreground text-background"
                : "border border-border/70 bg-card text-muted-foreground",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      <section className="mt-3 space-y-3">
        {cards.length === 0 ? (
          <EmptyActivities filter={filter} />
        ) : (
          cards.map((card) => <ActivityCard key={card.id} activity={card} />)
        )}
      </section>
    </main>
  );
}