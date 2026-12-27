import type { ReactNode } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";

import type { CommentViewModel } from "@/lib/comment-thread";
import { cn } from "@/lib/utils";

type CommentThreadItemProps = {
  comment: CommentViewModel;
  avatar: ReactNode;
  identityMark?: ReactNode;
  badge?: ReactNode;
  media?: ReactNode;
  actions?: ReactNode;
};

export function CommentThreadItem({
  comment,
  avatar,
  identityMark,
  badge,
  media,
  actions,
}: CommentThreadItemProps) {
  const {
    id,
    parentId,
    nested,
    deleted,
    authorName,
    createdAt,
    replyToName,
    body,
    profileHref,
  } = comment;
  return (
    <article
      data-comment-id={id}
      data-comment-parent={parentId ?? undefined}
      className={cn(
        "rounded-[18px] border p-3.5",
        nested ? "border-border/40 bg-secondary/40" : "border-border/60 bg-card",
      )}
    >
      {deleted ? (
        <div className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
          <Trash2 className="size-4 shrink-0" />
          {body}
        </div>
      ) : (
        <div className="flex min-w-0 gap-2.5">
          <div className="shrink-0">{avatar}</div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              {profileHref ? (
                <Link
                  href={profileHref}
                  data-comment-author="true"
                  className="truncate text-[13px] font-bold leading-5 text-foreground"
                  onClick={(event) => event.stopPropagation()}
                >
                  {authorName}
                </Link>
              ) : (
                <span
                  data-comment-author="true"
                  className="truncate text-[13px] font-bold leading-5 text-foreground"
                >
                  {authorName}
                </span>
              )}
              {identityMark}
              {badge}
              <time
                data-comment-time="true"
                className="num ml-auto shrink-0 text-[10px] font-normal leading-4 text-muted-foreground"
              >
                {createdAt}
              </time>
            </div>
            {replyToName ? (
              <p className="mt-1 text-xs font-medium text-primary/75">回复 @{replyToName}</p>
            ) : null}
            <p
              data-comment-content="true"
              className="mt-1 whitespace-pre-line break-words text-[15px] font-normal leading-6 text-foreground"
            >
              {body}
            </p>
            {media}
            {actions ? <div className="mt-1.5 flex items-center gap-1">{actions}</div> : null}
          </div>
        </div>
      )}
    </article>
  );
}
