import Link from "next/link";

import type { MessageTaskCardViewModel } from "@/lib/message-center";

export function CollaborationStatusMessage({
  task,
  timeLabel,
}: {
  task: MessageTaskCardViewModel;
  timeLabel: string;
}) {
  const isSkillBookingContext =
    task.taskType === "skills" && task.stage === "request_pending";

  if (isSkillBookingContext) {
    return (
      <section
        data-collaboration-status-message="true"
        data-skill-booking-context="true"
        aria-label="技能预约联系说明"
        className="mx-auto w-full max-w-[420px] rounded-[16px] border border-primary/15 bg-card/95 px-3.5 py-3 text-left shadow-sm"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-xs font-semibold text-foreground">
            因「<span className="break-words">{task.title}</span>」建立联系
          </p>
          <time className="shrink-0 text-[10px] text-muted-foreground">
            {timeLabel}
          </time>
        </div>
        <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">
          这是系统提供的预约上下文。建议先确认服务内容、时间、地点、费用和安全事项。
        </p>
        <Link
          href={task.href}
          className="tap-feedback mt-2 inline-flex min-h-11 items-center rounded-[10px] px-2 text-xs font-semibold text-primary hover:bg-primary/8"
        >
          查看预约进度
        </Link>
      </section>
    );
  }

  return (
    <div
      data-collaboration-status-message="true"
      className="mx-auto max-w-[88%] rounded-full bg-card/90 px-3 py-1.5 text-center text-[11px] leading-4 text-muted-foreground shadow-sm"
    >
      <span className="font-semibold text-foreground/70">{task.status}</span>
      <span className="mx-1.5 text-border">·</span>
      <time>{timeLabel}</time>
    </div>
  );
}
