import Link from "next/link";
import {
  CalendarDays,
  ChevronRight,
  Clock3,
  MapPin,
  Users,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ACTIVITY_CATEGORY_LABELS,
  ACTIVITY_PHASE_LABELS,
  ACTIVITY_PHASE_TONE,
  formatActivityTime,
} from "@/lib/activity-display";
import type { ActivityPhase } from "@/lib/server/activities";

export type ActivityCardItem = {
  id: string;
  title: string;
  summary: string;
  category: string;
  mode: string;
  locationName: string;
  startAt: Date;
  endAt: Date;
  capacity: number | null;
  signupCount: number;
  viewerStatus: string | null;
  phase: ActivityPhase;
};

export function ActivityCard({ activity }: { activity: ActivityCardItem }) {
  return (
    <Link
      href={`/activities/${activity.id}`}
      className="block rounded-[22px] border border-border/60 bg-card p-4 shadow-[var(--card-shadow)] transition hover:border-primary/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge className={`rounded-full px-2 py-0.5 text-[11px] ${ACTIVITY_PHASE_TONE[activity.phase]}`}>
              {ACTIVITY_PHASE_LABELS[activity.phase]}
            </Badge>
            <Badge variant="secondary" className="rounded-full px-2 py-0.5 text-[11px]">
              {ACTIVITY_CATEGORY_LABELS[activity.category] ?? "其他"}
            </Badge>
            {activity.viewerStatus === "waitlisted" ? (
              <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[11px]">
                候补中
              </Badge>
            ) : null}
            {activity.viewerStatus === "confirmed" ? (
              <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[11px]">
                已报名
              </Badge>
            ) : null}
          </div>
          <h3 className="mt-2 truncate text-[15px] font-semibold">{activity.title}</h3>
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
            {activity.summary}
          </p>
        </div>
        <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Clock3 className="size-3.5" />
          {formatActivityTime(activity.startAt, activity.endAt)}
        </span>
        <span className="inline-flex items-center gap-1">
          <MapPin className="size-3.5" />
          {activity.locationName}
        </span>
        <span className="inline-flex items-center gap-1">
          <Users className="size-3.5" />
          {activity.signupCount}
          {activity.capacity ? `/${activity.capacity}` : ""} 人
        </span>
      </div>
    </Link>
  );
}

export function EmptyActivities({ filter }: { filter: string }) {
  return (
    <div className="rounded-[22px] border border-dashed border-border/70 bg-card/60 px-5 py-10 text-center">
      <CalendarDays className="mx-auto size-7 text-muted-foreground" />
      <p className="mt-3 text-sm font-medium">
        {filter === "mine"
          ? "你还没有报名活动"
          : filter === "organized"
            ? "你还没有发起活动"
            : "近期还没有活动"}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {filter === "organized"
          ? "发起一场线下活动，让同校同学聚在一起。"
          : "去「发起活动」看看，或者晚点再来。"}
      </p>
      <Button asChild className="mt-4 min-h-11 rounded-full px-5">
        <Link href="/activities/new">发起活动</Link>
      </Button>
    </div>
  );
}