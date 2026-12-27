import type { ReactNode } from "react";
import { BadgeCheck, ShieldCheck } from "lucide-react";

import { IdentityMark } from "@/components/identity-mark";
import type { CampusAccessStatus } from "@/lib/campus-capabilities";
import {
  identityShortLabel,
  type IdentityType,
} from "@/lib/identity-recognition";
import { cn } from "@/lib/utils";

export function IdentityVerificationHero() {
  return (
    <section className="mt-4 overflow-hidden rounded-[22px] bg-[radial-gradient(circle_at_88%_10%,hsl(var(--primary)/.16),transparent_38%),hsl(var(--secondary)/.42)] p-5">
      <ShieldCheck className="size-7 text-primary" />
      <h2 className="mt-4 text-xl font-black tracking-tight">让同学知道你是真实校园用户</h2>
      <p className="mt-2 max-w-[44ch] text-sm leading-6 text-muted-foreground">
        不认证也能正常发帖、回复、私信和使用圈子。认证通过后，昵称旁会显示身份标识。
      </p>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">
        认证由校园同学圈提供，不代表学校官方认证。
      </p>
    </section>
  );
}

const IDENTITY_MARK_PREVIEWS: Array<{
  type: IdentityType;
  tone: string;
}> = [
  { type: "student", tone: "学生 · 蓝色学士帽" },
  { type: "alumni", tone: "校友 · 青绿校友册" },
  { type: "staff", tone: "教职工 · 金色公文包" },
  { type: "organization", tone: "社团组织 · 珊瑚色成员" },
  { type: "institution", tone: "校园机构 · 靛蓝建筑" },
  { type: "campus_service", tone: "校园服务 · 紫色店铺" },
];

export function IdentityTypeLegend() {
  return (
    <section className="mt-4 rounded-[18px] border border-border/60 bg-card p-4" data-testid="identity-type-legend">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold">六类认证标识</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            花章轮廓统一表示“身份已核验”，颜色和内部图形区分具体类型。
          </p>
        </div>
        <span className="shrink-0 text-[10px] font-medium text-muted-foreground">样式预览</span>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
        {IDENTITY_MARK_PREVIEWS.map((item) => (
          <li key={item.type} className="flex min-w-0 items-center gap-2">
            <IdentityMark
              identity={{
                type: item.type,
                label: `${identityShortLabel(item.type)}已通过`,
                shortLabel: identityShortLabel(item.type),
                status: "verified",
                subjectId: `preview-${item.type}`,
                subjectType: "user",
              }}
              variant="icon"
              interactive={false}
            />
            <span className="min-w-0 text-[11px] leading-4 text-muted-foreground">
              {item.tone}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t border-border/50 pt-3 text-[10px] leading-[17px] text-muted-foreground">
        标识预览不代表当前账号已认证；实际展示以审核通过的主身份为准。认证不能购买，也不等同于会员、成长徽章或圈子权限。
      </p>
    </section>
  );
}

export function IdentityStatusCard({
  status,
  detail,
}: {
  status: CampusAccessStatus;
  detail?: string;
}) {
  return (
    <section className="mt-4 rounded-[18px] border border-border/65 bg-card p-4 shadow-[0_8px_24px_rgba(40,52,68,.05)]">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-primary/10">
          <BadgeCheck className="size-5 text-primary" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">当前身份状态</p>
          <div className="mt-1"><IdentityMark status={status} /></div>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            {detail ?? "社区基础功能已开放，认证仅用于增加公开可信度。"}
          </p>
        </div>
      </div>
    </section>
  );
}

export function VerificationMethodCard({
  title,
  description,
  icon,
  status,
  children,
  className,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  status?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-[18px] border border-border/65 bg-card p-4", className)}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-secondary text-primary">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h3 className="font-bold">{title}</h3>
            {status ? <span className="shrink-0 text-[11px] font-semibold text-primary">{status}</span> : null}
          </div>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
        </div>
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}
