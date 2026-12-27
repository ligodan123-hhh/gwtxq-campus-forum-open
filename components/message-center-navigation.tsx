"use client";

import { memo, type KeyboardEvent } from "react";
import { Bell, MessageCircle, Users } from "lucide-react";

import type {
  MessageCenterSection,
  MessageCenterUnreadCounts,
  MessageChatFilter,
  MessageNotificationFilter,
} from "@/lib/message-center";
import { cn } from "@/lib/utils";

export type {
  MessageCenterSection,
  MessageChatFilter,
  MessageNotificationFilter,
} from "@/lib/message-center";

function CountBadge({ count, active = false }: { count: number; active?: boolean }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "num inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-[12px] font-bold leading-none tabular-nums",
        active ? "bg-white/20 text-current" : "bg-kapok text-white",
      )}
    >
      {count >= 100 ? "99+" : count}
    </span>
  );
}

const primarySections = [
  { id: "chat" as const, label: "聊天", icon: MessageCircle },
  { id: "contacts" as const, label: "联系人", icon: Users },
  { id: "notifications" as const, label: "通知", icon: Bell },
];

export const MessageCenterNavigation = memo(function MessageCenterNavigation({
  section,
  chatFilter,
  notificationFilter,
  counts,
  onSectionChange,
  onChatFilterChange,
  onNotificationFilterChange,
}: {
  section: MessageCenterSection;
  chatFilter: MessageChatFilter;
  notificationFilter: MessageNotificationFilter;
  counts: MessageCenterUnreadCounts;
  onSectionChange: (section: MessageCenterSection) => void;
  onChatFilterChange: (filter: MessageChatFilter) => void;
  onNotificationFilterChange: (filter: MessageNotificationFilter) => void;
}) {
  const chatFilters: Array<{ id: MessageChatFilter; label: string; count: number }> = [
    { id: "all", label: "全部", count: counts.chat },
    { id: "dm", label: "私聊", count: counts.dm },
    { id: "group", label: "群聊", count: counts.group },
    { id: "archived", label: "已归档", count: 0 },
  ];
  const notificationFilters: Array<{
    id: MessageNotificationFilter;
    label: string;
    count: number;
  }> = [
    { id: "all", label: "全部", count: counts.notifications },
    { id: "interactions", label: "互动", count: counts.notificationByCategory.interactions },
    { id: "system", label: "系统", count: counts.notificationByCategory.system },
    {
      id: "announcements",
      label: "公告",
      count: counts.notificationByCategory.announcements,
    },
  ];

  return (
    <div className="grid gap-3">
      <header className="flex min-w-0 items-baseline gap-2.5 pt-1">
        <h1 className="text-[26px] font-black leading-none">消息</h1>
        <span className={cn("text-[13px] font-bold", counts.total > 0 ? "text-kapok" : "text-muted-foreground")}>
          {counts.total > 0 ? (
            <><span className="num text-[16px]">{counts.total >= 100 ? "99+" : counts.total}</span> 条未读</>
          ) : "已全部读完"}
        </span>
        <span className="sr-only">
          {section === "chat"
            ? "和同学继续聊聊"
            : section === "contacts"
              ? "按置顶和姓名快速找到同学"
              : "回看与你有关的互动"}
        </span>
      </header>

      <nav
        aria-label="消息主分类"
        role="tablist"
        className="-mx-4 flex gap-1 border-b border-border/70 px-3 sm:-mx-5 sm:px-4"
      >
        {primarySections.map((item, index) => {
          const active = section === item.id;
          const count =
            item.id === "chat"
              ? counts.chat
              : item.id === "notifications"
                ? counts.notifications
                : 0;
          const handleArrowNavigation = (
            event: KeyboardEvent<HTMLButtonElement>,
          ) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const delta = event.key === "ArrowRight" ? 1 : -1;
            const nextIndex =
              (index + delta + primarySections.length) % primarySections.length;
            const next = primarySections[nextIndex];
            onSectionChange(next.id);
            document.getElementById(`message-tab-${next.id}`)?.focus();
          };
          return (
            <button
              key={item.id}
              id={`message-tab-${item.id}`}
              type="button"
              role="tab"
              aria-controls={`message-panel-${item.id}`}
              aria-selected={active}
              aria-pressed={active}
              tabIndex={active ? 0 : -1}
              className={cn(
                "message-primary-tab press relative flex min-h-11 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap px-3 text-[16px] transition-colors",
                active ? "font-bold text-foreground" : "font-medium text-muted-foreground",
              )}
              onClick={() => onSectionChange(item.id)}
              onKeyDown={handleArrowNavigation}
            >
              <span className="shrink-0 whitespace-nowrap">{item.label}</span>
              {count > 0 ? <CountBadge count={count} /> : null}
              <span
                aria-hidden
                className={cn(
                  "absolute inset-x-3 -bottom-px h-[3px] rounded-full transition-colors duration-200",
                  active ? "bg-primary" : "bg-transparent",
                )}
              />
            </button>
          );
        })}
      </nav>

      {section !== "contacts" ? (
        <nav
          aria-label={section === "chat" ? "聊天筛选" : "通知筛选"}
          className={cn(
            "no-scrollbar -mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 pb-0.5 sm:-mx-5 sm:px-5",
            section === "chat" && "justify-start",
          )}
        >
          {(section === "chat" ? chatFilters : notificationFilters).map((item) => {
          const active =
            section === "chat"
              ? chatFilter === item.id
              : notificationFilter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              className={cn(
                "press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold transition-colors",
                active ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground",
              )}
              onClick={() => {
                if (section === "chat")
                  onChatFilterChange(item.id as MessageChatFilter);
                else
                  onNotificationFilterChange(
                    item.id as MessageNotificationFilter,
                  );
              }}
            >
              {item.label}
              <CountBadge count={item.count} active={active} />
            </button>
          );
          })}
        </nav>
      ) : null}
    </div>
  );
});
