"use client";

import { CalendarClock, MapPin, MessageCircle, Sparkles, UsersRound } from "lucide-react";

import { Input } from "@/components/ui/input";
import { CampusDateTimeField } from "@/components/ui/campus-date-field";
import type { NetworkContactViewModel } from "@/lib/network";
import type { PublishType } from "@/lib/publish-definitions";
import {
  COMMENT_PERMISSION_OPTIONS,
  CONTENT_DISCLOSURE_OPTIONS,
  NON_SCHEDULABLE_TYPES,
  type CommentPermission,
  type ContentDisclosure,
} from "@/lib/publishing";
import { cn } from "@/lib/utils";

type Visibility = "public" | "followers" | "private";

function ChoiceGroup<T extends string>({
  value,
  items,
  onChange,
}: {
  value: T;
  items: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-pressed={value === item.value}
          className={cn(
            "min-h-10 rounded-full border px-3 text-xs font-bold transition",
            value === item.value
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-background text-muted-foreground",
          )}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function PublishingOptionsPanel({
  type,
  visibility,
  commentPermission,
  contentDisclosure,
  sourceNote,
  locationLabel,
  scheduledAt,
  contacts,
  coauthorAccountIds,
  showLocationField = true,
  aiDisclosureVisible = true,
  onVisibilityChange,
  onCommentPermissionChange,
  onContentDisclosureChange,
  onSourceNoteChange,
  onLocationLabelChange,
  onScheduledAtChange,
  onCoauthorsChange,
}: {
  type: PublishType;
  visibility: Visibility;
  commentPermission: CommentPermission;
  contentDisclosure: ContentDisclosure;
  sourceNote: string;
  locationLabel: string;
  scheduledAt: string;
  contacts: NetworkContactViewModel[];
  coauthorAccountIds: string[];
  showLocationField?: boolean;
  aiDisclosureVisible?: boolean;
  onVisibilityChange: (value: Visibility) => void;
  onCommentPermissionChange: (value: CommentPermission) => void;
  onContentDisclosureChange: (value: ContentDisclosure) => void;
  onSourceNoteChange: (value: string) => void;
  onLocationLabelChange: (value: string) => void;
  onScheduledAtChange: (value: string) => void;
  onCoauthorsChange: (value: string[]) => void;
}) {
  const schedulable = !NON_SCHEDULABLE_TYPES.has(type);
  const coauthorCandidates = contacts.filter(
    (contact) => contact.accountId && contact.relationship === "mutual",
  );
  return (
    <section className="theme-card grid gap-5 rounded-[22px] p-4" data-testid="publishing-options">
      <div className="grid gap-2">
        <p className="flex items-center gap-2 text-sm font-bold">
          <Sparkles className="size-4 text-primary" /> 内容声明
        </p>
        <ChoiceGroup
          value={contentDisclosure}
          items={CONTENT_DISCLOSURE_OPTIONS
            .filter(
              ({ value }) =>
                aiDisclosureVisible ||
                (value !== "ai_assisted" && value !== "ai_generated"),
            )
            .map(({ value, label }) => ({ value, label }))}
          onChange={onContentDisclosureChange}
        />
        {contentDisclosure === "repost" ? (
          <Input
            value={sourceNote}
            maxLength={500}
            placeholder="填写原作者、原链接或其他可核验来源"
            aria-label="转载来源"
            onChange={(event) => onSourceNoteChange(event.target.value)}
          />
        ) : null}
      </div>

      <div className="grid gap-2">
        <p className="flex items-center gap-2 text-sm font-bold">
          <MessageCircle className="size-4 text-primary" /> 可见范围与评论
        </p>
        <ChoiceGroup
          value={visibility}
          items={[
            { value: "public", label: "公开" },
            { value: "followers", label: "关注者可见" },
            { value: "private", label: "仅自己可见" },
          ]}
          onChange={onVisibilityChange}
        />
        <ChoiceGroup
          value={commentPermission}
          items={COMMENT_PERMISSION_OPTIONS}
          onChange={onCommentPermissionChange}
        />
      </div>

      {showLocationField ? (
        <label className="grid gap-2 text-sm font-bold">
          <span className="flex items-center gap-2">
            <MapPin className="size-4 text-primary" /> 校园地点（可选）
          </span>
          <Input
            value={locationLabel}
            maxLength={80}
            placeholder="例如：大学城校区图书馆"
            onChange={(event) => onLocationLabelChange(event.target.value)}
          />
        </label>
      ) : null}

      <CampusDateTimeField
        label={<span className="flex items-center gap-2"><CalendarClock className="size-4 text-primary" />定时发布</span>}
        value={scheduledAt}
        disabled={!schedulable}
        description={
          schedulable
            ? "按校园时间（北京时间）发布，至少提前 10 分钟，最多 30 天；留空则立即发布。"
            : "这类内容时效性较强，只支持立即发布。"
        }
        onValueChange={onScheduledAtChange}
      />

      <div className="grid gap-2">
        <p className="flex items-center gap-2 text-sm font-bold">
          <UsersRound className="size-4 text-primary" /> 共同创作者（可选，最多 3 人）
        </p>
        {coauthorCandidates.length ? (
          <div className="flex flex-wrap gap-2">
            {coauthorCandidates.map((contact) => {
              const accountId = contact.accountId!;
              const selected = coauthorAccountIds.includes(accountId);
              return (
                <button
                  key={accountId}
                  type="button"
                  aria-pressed={selected}
                  className={cn(
                    "min-h-11 rounded-full border px-3 text-xs font-bold",
                    selected
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background",
                  )}
                  onClick={() => {
                    if (selected)
                      onCoauthorsChange(coauthorAccountIds.filter((id) => id !== accountId));
                    else if (coauthorAccountIds.length < 3)
                      onCoauthorsChange([...coauthorAccountIds, accountId]);
                  }}
                >
                  {contact.displayName}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs leading-5 text-muted-foreground">
            互相关注的联系人会出现在这里；对方接受后才会公开署名。
          </p>
        )}
      </div>
    </section>
  );
}
