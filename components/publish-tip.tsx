"use client";

import { useEffect, useState } from "react";
import { Info, X } from "lucide-react";

import { cn } from "@/lib/utils";

type PublishTipType =
  | "daily"
  | "market"
  | "skills"
  | "lost"
  | "treehole"
  | "buddy"
  | "errand"
  | "circle"
  | "create-circle";

const TIPS: Record<PublishTipType, { title: string; lines: string[] } | null> = {
  treehole: {
    title: "这里是匿名树洞",
    lines: [
      "发布后不会显示你的昵称、头像、标识，其他人也看不到是谁发的。",
      "不要写能认出具体某人或自己的细节；被冒犯的同学可以举报，我们会处理。",
    ],
  },
  market: {
    title: "二手交易：把关键信息写在前面",
    lines: [
      "成色、入手价、期望价、能不能当面验货，写清楚会少掉一半来回。",
      "平台不做担保交易，建议校内当面交易，先验货再给钱。",
    ],
  },
  lost: {
    title: "失物招领：写清时间地点和特征",
    lines: ["丢了什么、大概在哪丢的、有什么可辨认的细节；捡到东西请不要公开完整卡号或证件号。"],
  },
  skills: {
    title: "技能互助：说清能做什么、怎么结算",
    lines: ["服务内容、可约时间、价格或互换方式写清楚；涉及付款请当面确认，平台不介入纠纷。"],
  },
  buddy: {
    title: "找搭子：写清时间和人数",
    lines: ["时间、地点、想找几个人、大概做什么；第一次见面建议选校内公共场所。"],
  },
  errand: {
    title: "帮拿快递：写清取件点和时间",
    lines: ["取件点、取件时间窗、送达方式；不要把取件码直接写在标题里。"],
  },
  circle: {
    title: "发布到圈子：先看圈子规则",
    lines: ["圈内内容对成员可见；和圈子主题无关的内容建议发到校园日常。"],
  },
  "create-circle": {
    title: "创建圈子前先想清楚",
    lines: ["一个人最多创建 1 个长期圈子；名字和简介会公开，之后可以修改。"],
  },
  daily: null,
};

function storageKey(type: PublishTipType) {
  return `gwtxq.publish-tip.${type}.dismissed`;
}

export function PublishTip({ type }: { type: PublishTipType }) {
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem(storageKey(type)) === "1";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(storageKey(type)) === "1");
    } catch {
      setDismissed(true);
    }
  }, [type]);

  const tip = TIPS[type];
  if (!tip || dismissed) return null;

  return (
    <section
      aria-label={tip.title}
      className={cn(
        "grid gap-2 rounded-[18px] border px-4 py-3 text-[13px] leading-6",
        type === "treehole"
          ? "obj-letter border-white/10"
          : "border-primary/15 bg-primary/[0.04]",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex items-center gap-1.5 font-bold">
          <Info className="size-4 shrink-0" />
          {tip.title}
        </span>
        <button
          type="button"
          aria-label="以后不再提示"
          className="tap-feedback -mr-1 -mt-0.5 inline-flex min-h-9 shrink-0 items-center gap-1 rounded-[10px] px-1.5 text-[12px] font-semibold opacity-80 hover:opacity-100"
          onClick={() => {
            try {
              window.localStorage.setItem(storageKey(type), "1");
            } catch {
              // ignore storage failures
            }
            setDismissed(true);
          }}
        >
          不再提示
          <X className="size-3.5" />
        </button>
      </div>
      <ul className="grid gap-1">
        {tip.lines.map((line) => (
          <li key={line} className="flex gap-2">
            <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-current opacity-45" />
            <span className="min-w-0">{line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}