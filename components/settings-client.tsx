"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ComponentType } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  BellOff,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  EyeOff,
  GraduationCap,
  Database,
  Download,
  Info,
  LockKeyhole,
  LoaderCircle,
  LogOut,
  MessageSquarePlus,
  MessageSquareWarning,
  Moon,
  Palette,
  ReceiptText,
  ShieldCheck,
  Users,
} from "lucide-react";

import type { FeedLayout } from "@/components/feed-card";
import { HiddenFunctionCirclesSheet } from "@/components/hidden-function-circles-sheet";
import { MediaImage } from "@/components/media-image";
import { RemoteAvatar } from "@/components/remote-avatar";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { NotificationPreferencesCard } from "@/components/notification-preferences-card";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/select";
import { useMockStore } from "@/hooks/use-mock-store";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { useCommunityPreferences, useDatabaseBackend } from "@/components/server-state-provider";
import { apiRequest } from "@/lib/api-client";
import { AuthService } from "@/lib/auth-service";
import {
  getAllCircles,
  getBlockedUsers,
  getHiddenFunctionCircles,
} from "@/lib/mock-store";
import type {
  DmPermission,
  PrivacySettings,
  Profile,
  ProfileVisibility,
} from "@/lib/mock-data";
import {
  resolveSocialGraphListVisibility,
  type SocialGraphListType,
  type SocialGraphListVisibility,
} from "@/lib/social-graph";
import type { ThemeKey } from "@/lib/themes";
import {
  reportStatusLabels,
  reportTargetLabels,
  type ReportRecordViewModel,
  type ReportTargetType,
} from "@/lib/reports";
import { FeedbackEntry } from "@/components/feedback-entry";
import { cn, formatRelativeTime } from "@/lib/utils";
import { isFeaturePublic } from "@/lib/platform-features";
import { clearNavigationMemory } from "@/lib/navigation-prefetch";
import { usePwaInstall } from "@/components/pwa-install-provider";
import type { PwaInstallStatus } from "@/lib/pwa-install";

type SettingsClientProps = {
  initialProfile: Profile;
};

type SheetType =
  | "account"
  | "privacy"
  | "appearance"
  | "hidden-circles"
  | "blocked-users"
  | "feed-preferences"
  | "reports"
  | "install"
  | "feedback"
  | null;

const themeChoices: {
  key: ThemeKey;
  label: string;
  subtitle: string;
  swatch: string;
}[] = [
  {
    key: "sunrise",
    label: "清新校园",
    subtitle: "校园绿意，轻盈明亮",
    swatch: "bg-primary",
  },
  {
    key: "night",
    label: "黑夜",
    subtitle: "夜读模式，降低亮度",
    swatch: "bg-slate-900",
  },
];

const layoutChoices: {
  key: Extract<FeedLayout, "comfortable" | "compact">;
  label: string;
  subtitle: string;
}[] = [
  { key: "comfortable", label: "舒适单列", subtitle: "适合阅读讨论和长内容" },
  { key: "compact", label: "双列浏览", subtitle: "适合快速浏览图片和校园信息" },
];

function SettingSwitch({
  checked,
  label,
  onClick,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={checked}
      className="tap-feedback flex h-11 w-12 shrink-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45"
      onClick={onClick}
    >
      <span
        className={cn(
          "flex h-7 w-12 items-center rounded-full p-0.5 transition duration-200",
          checked ? "bg-primary" : "bg-border/60",
        )}
      >
        <span
          className={cn(
            "size-[22px] rounded-full bg-card shadow-[0_1px_2px_rgba(0,0,0,0.08),0_1px_1px_rgba(0,0,0,0.04)] transition duration-200",
            checked && "translate-x-5",
          )}
        />
      </span>
    </button>
  );
}

function SettingsRow({
  icon: Icon,
  title,
  right,
  onClick,
  accent,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  right?: string;
  onClick?: () => void;
  accent?: "teal" | "blue" | "gold" | "coral" | "mint" | "ink";
}) {
  // 简约高级感：所有设置项图标统一中性 primary 色，不再区分 accent
  const iconAccent = "bg-primary/10 text-primary";

  return (
    <button
      type="button"
      className="press flex min-h-16 w-full min-w-0 items-center gap-3 border-b border-border/50 px-4 py-3 text-left transition-colors duration-150 last:border-b-0 hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      onClick={onClick}
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-[14px]", iconAccent)}>
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-foreground">
        {title}
      </span>
      {right ? (
        <span className="max-w-[30%] truncate text-right text-xs text-muted-foreground">{right}</span>
      ) : null}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" />
    </button>
  );
}

function privacyLabel(settings: PrivacySettings) {
  if (settings.dmPermission === "none") return "私信关闭";
  if (settings.profileVisibility === "private") return "仅自己";
  return "部分公开";
}

function normalizeRelationshipListPrivacy(
  settings: PrivacySettings,
): PrivacySettings {
  const privacy = settings as unknown as Record<string, unknown>;
  return {
    ...settings,
    followingListVisibility: resolveSocialGraphListVisibility(
      privacy,
      "following",
    ),
    followerListVisibility: resolveSocialGraphListVisibility(
      privacy,
      "followers",
    ),
  };
}

function layoutLabel(layout: FeedLayout) {
  return layout === "comfortable" ? "舒适单列" : "双列浏览";
}

function pwaStatusLabel(status: PwaInstallStatus) {
  if (status === "installed") return "已安装";
  if (status === "available") return "可直接安装";
  if (status === "prompting") return "安装中";
  if (status === "accepted") return "等待完成";
  if (status === "checking") return "检查中";
  return "安装方法";
}

function copyTextFallback(value: string) {
  const activeElement =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.inset = "0 auto auto -9999px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, value.length);
  const copied = document.execCommand("copy");
  textarea.remove();
  activeElement?.focus();
  return copied;
}

const contentTypeLabels: Record<string, string> = {
  post: "普通帖子",
  circle: "圈子内容",
  buddy: "搭子/组队",
  market: "二手市场",
  errand: "校园跑腿",
  skills: "技能服务",
  lost: "失物招领",
  treehole: "树洞吐槽",
  topic: "话题内容",
  game: "游戏内容",
};

export function SettingsClient({ initialProfile }: SettingsClientProps) {
  const router = useRouter();
  const databaseBackend = useDatabaseBackend();
  const bootstrap = useAppBootstrap();
  const premiumPublic = isFeaturePublic(
    bootstrap.data?.features,
    "personalPremium",
  );
  const communityPreferences = useCommunityPreferences();
  const queryClient = useQueryClient();
  const { theme, setTheme } = useTheme();
  const pwaInstall = usePwaInstall();
  const {
    state,
    updatePrivacy,
    setThemePreference,
    restoreHiddenCircle,
    unblockUser,
    unmuteFeedSource,
    unmuteContentType,
  } = useMockStore();
  const serverProfile = useQuery({
    queryKey: ["me", "profile"],
    queryFn: () =>
      apiRequest<
        Pick<
          Profile,
          | "id"
          | "nickname"
          | "initials"
          | "bio"
          | "college"
          | "year"
          | "major"
          | "birthDate"
        > & {
          gender?: string;
          avatarMediaId?: string | null;
          avatarUrl?: string | null;
        }
      >("/api/me/profile"),
    enabled: databaseBackend,
  });
  const serverPreferences = useQuery({
    queryKey: ["me", "preferences"],
    queryFn: () =>
      apiRequest<{
        privacy: Partial<PrivacySettings>;
        feedLayout: "comfortable" | "compact";
        mutedSources: string[];
        mutedTypes: string[];
      }>("/api/me/preferences"),
    enabled: databaseBackend,
  });
  const serverBlocks = useQuery({
    queryKey: ["me", "blocks"],
    queryFn: () =>
      apiRequest<Array<{ userId: string; nickname: string; initials: string }>>(
        "/api/me/blocks",
      ),
    enabled: databaseBackend,
  });
  const serverReports = useQuery({
    queryKey: ["me", "reports"],
    queryFn: () => apiRequest<ReportRecordViewModel[]>("/api/me/reports"),
    enabled: databaseBackend,
  });
  const localProfile = state.profile ?? initialProfile;
  const profile: Profile =
    databaseBackend && serverProfile.data
      ? {
          ...localProfile,
          ...serverProfile.data,
          avatarMediaId: serverProfile.data.avatarMediaId ?? undefined,
          gender:
            serverProfile.data.gender === "male"
              ? "男"
              : serverProfile.data.gender === "female"
                ? "女"
                : undefined,
        }
      : localProfile;
  const account = AuthService.currentAccount();
  const [sheetOpen, setSheetOpen] = useState<SheetType>(null);
  const [dialog, setDialog] = useState<{
    title: string;
    description?: string;
    type?: "about";
  } | null>(null);
  const [installCopyStatus, setInstallCopyStatus] = useState<
    "idle" | "copied" | "error"
  >("idle");
  const [privacyDraft, setPrivacyDraft] = useState<PrivacySettings>(
    normalizeRelationshipListPrivacy(profile.privacySettings),
  );
  const [draftTheme, setDraftTheme] = useState<ThemeKey>(
    theme === "night" ? "night" : "sunrise",
  );
  const [draftLayout, setDraftLayout] = useState<
    Extract<FeedLayout, "comfortable" | "compact">
  >(communityPreferences.layout === "comfortable" ? "comfortable" : "compact");
  const [reportFilter, setReportFilter] = useState<
    "全部" | "已收到" | "处理中" | "已处理" | "未发现违规"
  >("全部");
  const hiddenFunctionCircles = databaseBackend
    ? []
    : getHiddenFunctionCircles(state);
  const blockedUsers = databaseBackend
    ? (serverBlocks.data ?? []).map((user) => ({
        id: user.userId,
        nickname: user.nickname,
        initials: user.initials,
        handle: "数据库黑名单",
      }))
    : getBlockedUsers(state);
  const circles = getAllCircles(state);
  const mutedSources = databaseBackend
    ? (serverPreferences.data?.mutedSources ?? [])
    : state.feedPreferences.mutedSourceSlugs;
  const mutedTypes = databaseBackend
    ? (serverPreferences.data?.mutedTypes ?? [])
    : state.feedPreferences.mutedContentTypes;
  const allReportRecords = databaseBackend
    ? (serverReports.data ?? []).map((record) => ({
        ...record,
        status: reportStatusLabels[record.status],
      }))
    : state.reportRecords;
  const reportRecords = allReportRecords.filter(
    (record) => reportFilter === "全部" || record.status === reportFilter,
  );

  useEffect(() => {
    setPrivacyDraft(normalizeRelationshipListPrivacy(profile.privacySettings));
  }, [profile.privacySettings]);

  useEffect(() => {
    if (!databaseBackend || !serverPreferences.data) return;
    setPrivacyDraft((current) =>
      normalizeRelationshipListPrivacy({
        ...current,
        ...(serverPreferences.data.privacy ?? {}),
      } as PrivacySettings),
    );
    setDraftLayout(serverPreferences.data.feedLayout);
  }, [databaseBackend, serverPreferences.data]);

  async function handleUnblock(userId: string) {
    if (!databaseBackend) {
      unblockUser(userId);
      return;
    }
    await apiRequest("/api/me/blocks", {
      method: "DELETE",
      body: JSON.stringify({ userId }),
    });
    await Promise.all([
      serverBlocks.refetch(),
      queryClient.invalidateQueries({ queryKey: ["feed"] }),
    ]);
  }

  async function handleUnmute(kind: "source" | "type", value: string) {
    if (!databaseBackend) {
      if (kind === "source") unmuteFeedSource(value);
      else unmuteContentType(value);
      return;
    }
    await apiRequest("/api/me/preferences", {
      method: "PATCH",
      body: JSON.stringify({
        mutedSources:
          kind === "source"
            ? mutedSources.filter((item) => item !== value)
            : mutedSources,
        mutedTypes:
          kind === "type"
            ? mutedTypes.filter((item) => item !== value)
            : mutedTypes,
      }),
    });
    await serverPreferences.refetch();
  }

  function openAppearance() {
    setDraftLayout(communityPreferences.layout === "comfortable" ? "comfortable" : "compact");
    setSheetOpen("appearance");
  }

  async function savePrivacy() {
    updatePrivacy(privacyDraft);
    if (databaseBackend)
      await apiRequest("/api/me/preferences", {
        method: "PATCH",
        body: JSON.stringify({ privacy: privacyDraft }),
      });
    setSheetOpen(null);
    setDialog({
      title: "隐私设置已保存",
      description: "公开资料、关注关系和私信权限已更新。",
    });
  }

  function applyAppearance() {
    communityPreferences.setLayout(draftLayout);
    setSheetOpen(null);
    setDialog({
      title: "信息流布局已应用",
      description: `已切换为「${layoutLabel(draftLayout)}」。`,
    });
  }

  function toggleNightMode() {
    const next = theme === "night" ? "sunrise" : "night";
    setTheme(next);
    setThemePreference(next);
  }

  async function logout() {
    if (databaseBackend) {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } else {
      AuthService.logout();
    }
    queryClient.clear();
    clearNavigationMemory();
    window.location.replace("/login");
  }

  async function copyInstallationAddress() {
    const address = window.location.origin;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(address);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        copied = copyTextFallback(address);
      } catch {
        copied = false;
      }
    }
    setInstallCopyStatus(copied ? "copied" : "error");
  }

  function renderPrivacySwitch(
    label: string,
    key: keyof Pick<
      PrivacySettings,
      | "showCircles"
      | "showPosts"
      | "showBadges"
      | "showCampusVerified"
      | "showLikes"
      | "showCollege"
      | "showYear"
      | "showMajor"
      | "showGender"
      | "showAge"
      | "showHometown"
      | "showCurrentRegion"
      | "showCampusLocation"
      | "showMbti"
      | "showInterests"
      | "showLanguages"
      | "showSocialGoal"
      | "showStatus"
      | "showCanHelp"
      | "showFollowingCount"
      | "showFollowerCount"
    >,
  ) {
    const optInKeys: Array<keyof PrivacySettings> = [
      "showCurrentRegion",
      "showCampusLocation",
      "showLanguages",
      "showSocialGoal",
    ];
    const checked = optInKeys.includes(key)
      ? privacyDraft[key] === true
      : privacyDraft[key] !== false;

    return (
      <div className="flex items-center justify-between rounded-[18px] bg-secondary/35 p-3 text-left text-sm font-semibold">
        {label}
        <SettingSwitch
          checked={checked}
          label={`切换${label}可见性`}
          onClick={() =>
            setPrivacyDraft((current) => ({ ...current, [key]: !checked }))
          }
        />
      </div>
    );
  }

  function renderRelationshipListVisibility(
    label: string,
    type: SocialGraphListType,
  ) {
    const key =
      type === "following"
        ? "followingListVisibility"
        : "followerListVisibility";
    const value = resolveSocialGraphListVisibility(
      privacyDraft as unknown as Record<string, unknown>,
      type,
    );
    return (
      <label className="grid gap-1.5 rounded-[18px] bg-secondary/35 p-3 text-sm font-semibold">
        {label}
        <CustomSelect
          value={value}
          ariaLabel={label}
          options={[
            { value: "public", label: "所有人" },
            { value: "followers", label: "关注我的人" },
            { value: "private", label: "仅自己" },
          ]}
          onChange={(next) =>
            setPrivacyDraft((current) => ({
              ...current,
              [key]: next as SocialGraphListVisibility,
            }))
          }
        />
      </label>
    );
  }

  if (databaseBackend && serverProfile.isLoading)
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoaderCircle className="size-6 animate-spin text-primary" />
      </div>
    );

  return (
    <>
      <header className="sticky top-0 z-30 -mx-4 flex h-14 items-center justify-between border-b border-border/60 bg-background px-4 sm:-mx-5 sm:px-5">
        <Button
          asChild
          variant="ghost"
          size="icon"
          aria-label="返回我的页面"
          className="press size-11 rounded-full text-foreground hover:bg-secondary hover:text-primary"
        >
          <Link href="/me">
            <ArrowLeft className="size-[18px]" />
          </Link>
        </Button>
        <h1 className="text-[19px] font-black text-foreground">设置</h1>
        <span className="size-11" />
      </header>

      <section className="grid gap-6 pt-5">
        <Link
          href="/settings/profile"
          className="press flex min-w-0 items-center gap-3.5 rounded-[20px] border border-border/60 bg-card p-4 text-left"
        >
          {databaseBackend && serverProfile.data?.avatarUrl ? (
            <RemoteAvatar
              url={serverProfile.data.avatarUrl}
              initials={profile.initials}
              name={profile.nickname}
              className="size-14 shrink-0 rounded-[16px]"
            />
          ) : !databaseBackend && profile.avatarMediaId ? (
            <MediaImage
              assetId={profile.avatarMediaId}
              alt={`${profile.nickname}的头像`}
              className="size-14 shrink-0 rounded-[16px]"
            />
          ) : (
            <span className="flex size-14 shrink-0 items-center justify-center rounded-[16px] bg-primary/10 text-2xl font-black text-primary">
              {profile.initials}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[19px] font-black text-foreground">
              {profile.nickname}
            </span>
            <span className="mt-1 block truncate text-[13px] text-foreground/65">
              编辑个人资料 · {profile.college} · {profile.year}
            </span>
          </span>
          <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" />
        </Link>

        <section className="grid gap-2.5">
          <h2 className="px-1 text-xs font-bold tracking-wide text-muted-foreground">账号与安全</h2>
          <div className="overflow-hidden rounded-[20px] border border-border/60 bg-card">
            <SettingsRow
              icon={ShieldCheck}
              accent="gold"
              title="社区与安全"
              right="规范"
              onClick={() => router.push("/community-guidelines")}
            />
            <SettingsRow
              icon={ShieldCheck}
              accent="teal"
              title="账号与安全"
              right="安全设置"
              onClick={() => setSheetOpen("account")}
            />
            <SettingsRow
              icon={GraduationCap}
              accent="gold"
              title="校园身份认证"
              right="查看状态"
              onClick={() => router.push("/settings/verification")}
            />
            <SettingsRow
              icon={ShieldCheck}
              accent="mint"
              title="身份与徽章"
              right="成长路线"
              onClick={() => router.push("/me/badges")}
            />
            {databaseBackend ? (
              <SettingsRow
                icon={Users}
                accent="teal"
                title="人脉"
                right="可能认识的同学"
                onClick={() => router.push("/network")}
              />
            ) : null}
            {premiumPublic ? <SettingsRow
              icon={CreditCard}
              accent="gold"
              title="个人 Plus"
              right="权益预览"
              onClick={() => router.push("/me/premium")}
            /> : null}
            {premiumPublic ? <SettingsRow
              icon={ReceiptText}
              accent="blue"
              title="订单记录"
              right="查看"
              onClick={() => router.push("/me/orders")}
            /> : null}
            <SettingsRow
              icon={LockKeyhole}
              accent="blue"
              title="隐私设置"
              right={privacyLabel(profile.privacySettings)}
              onClick={() => setSheetOpen("privacy")}
            />
            <SettingsRow
              icon={Ban}
              accent="coral"
              title="黑名单管理"
              right={
                blockedUsers.length > 0 ? `${blockedUsers.length} 人` : "无拉黑"
              }
              onClick={() => setSheetOpen("blocked-users")}
            />
            <SettingsRow
              icon={MessageSquareWarning}
              accent="coral"
              title="安全与反馈"
              right={
                allReportRecords.length > 0 ? `${allReportRecords.length} 条` : "暂无"
              }
              onClick={() => router.push("/settings/safety")}
            />
            <SettingsRow
              icon={EyeOff}
              accent="ink"
              title="已隐藏功能圈管理"
              right={
                hiddenFunctionCircles.length > 0
                  ? `${hiddenFunctionCircles.length} 个`
                  : "无隐藏"
              }
              onClick={() => setSheetOpen("hidden-circles")}
            />
          </div>
        </section>

        <section className="grid gap-1.5 rounded-[16px] bg-secondary/45 px-4 py-3 text-[12px] leading-5 text-foreground/65">
          <p>
            <span className="font-bold text-foreground">隐藏功能圈</span>
            ：从圈子入口收起，可恢复。
          </p>
          <p>
            <span className="font-bold text-foreground">静音内容</span>
            ：大厅不推荐，圈子里仍能看。
          </p>
          <p>
            <span className="font-bold text-foreground">拉黑用户</span>
            ：全站不看对方内容，可解除。
          </p>
        </section>

        <section className="grid gap-2.5">
          <h2 className="px-1 text-xs font-bold tracking-wide text-muted-foreground">个性化与外观</h2>
          <div className="overflow-hidden rounded-[20px] border border-border/60 bg-card">
            <SettingsRow
              icon={Palette}
              accent="teal"
              title="信息流布局"
              right={layoutLabel(communityPreferences.layout)}
              onClick={() => openAppearance()}
            />
            <SettingsRow
              icon={BellOff}
              accent="gold"
              title="信息流偏好"
              right={
                mutedSources.length + mutedTypes.length > 0
                  ? `${mutedSources.length + mutedTypes.length} 项`
                  : "无静音"
              }
              onClick={() => setSheetOpen("feed-preferences")}
            />
            <div className="flex min-h-16 min-w-0 items-center gap-3 px-4 py-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[14px] bg-primary/10 text-primary">
                <Moon className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-foreground">
                夜间模式
              </span>
              <SettingSwitch
                checked={theme === "night"}
                label="切换夜间模式"
                onClick={toggleNightMode}
              />
            </div>
          </div>
        </section>

        <NotificationPreferencesCard />

        <section className="grid gap-2.5">
          <h2 className="px-1 text-xs font-bold tracking-wide text-muted-foreground">其他</h2>
          <div className="overflow-hidden rounded-[20px] border border-border/60 bg-card">
            <SettingsRow
              icon={Download}
              accent="teal"
              title="安装校园同学圈"
              right={pwaStatusLabel(pwaInstall.state.status)}
              onClick={() => {
                setInstallCopyStatus("idle");
                setSheetOpen("install");
              }}
            />
            <SettingsRow
              icon={LockKeyhole}
              accent="blue"
              title="隐私说明"
              right="查看"
              onClick={() => router.push("/privacy")}
            />
            <SettingsRow
              icon={MessageSquarePlus}
              accent="teal"
              title="意见反馈"
              right="告诉我们"
              onClick={() => setSheetOpen("feedback")}
            />
            <SettingsRow
              icon={Info}
              accent="mint"
              title="关于我们"
              right="声明"
              onClick={() =>
                setDialog({
                  title: "关于校园同学圈",
                  type: "about",
                })
              }
            />
          </div>
        </section>

        <Button
          type="button"
          variant="outline"
          className="press min-h-[52px] rounded-[20px] border border-kapok/25 bg-card font-semibold text-kapok hover:bg-kapok/10"
          onClick={() => void logout()}
        >
          <LogOut className="size-[18px]" />
          退出登录
        </Button>
      </section>

      <MockSheet
        open={sheetOpen === "install"}
        title="安装校园同学圈"
        description="安装后可从桌面或主屏幕打开，并以独立应用窗口运行。"
        onClose={() => setSheetOpen(null)}
      >
        <div className="grid gap-3" aria-live="polite">
          {pwaInstall.state.status === "installed" ? (
            <div className="rounded-[18px] bg-primary/10 p-4 text-sm leading-6 text-primary">
              <p className="flex items-center gap-2 font-black">
                <Check className="size-5" />已安装
              </p>
              <p className="mt-1 text-foreground/70">可以从桌面、开始菜单或手机主屏幕打开。</p>
            </div>
          ) : null}

          {pwaInstall.state.status === "available" || pwaInstall.state.status === "prompting" ? (
            <Button
              type="button"
              className="h-12 rounded-[16px]"
              disabled={!pwaInstall.state.canPrompt || pwaInstall.state.status === "prompting"}
              onClick={() => void pwaInstall.requestInstall()}
            >
              {pwaInstall.state.status === "prompting" ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Download className="size-4" />
              )}
              {pwaInstall.state.status === "prompting" ? "正在打开安装窗口" : "立即安装"}
            </Button>
          ) : null}

          {pwaInstall.state.status === "accepted" ? (
            <div className="rounded-[18px] bg-primary/10 p-4 text-sm leading-6">
              <p className="flex items-center gap-2 font-black text-primary">
                <Check className="size-5" />安装请求已确认
              </p>
              <p className="mt-1 text-foreground/70">
                请等待浏览器完成安装；安装成功后可从桌面或主屏幕打开。
              </p>
            </div>
          ) : null}

          {pwaInstall.state.status === "checking" ? (
            <p className="rounded-[18px] bg-secondary/40 p-4 text-sm leading-6 text-foreground/75">
              正在检查当前浏览器的安装能力…
            </p>
          ) : null}

          {["manual", "cancelled", "error"].includes(pwaInstall.state.status) &&
          pwaInstall.state.environment === "ios-safari" ? (
            <div className="rounded-[18px] bg-secondary/40 p-4 text-sm leading-6 text-foreground/80">
              <p className="font-black text-foreground">用 Safari 添加到主屏幕</p>
              <ol className="mt-2 grid list-decimal gap-1.5 pl-5">
                <li>点击 Safari 工具栏中的“分享”按钮。</li>
                <li>向下找到“添加到主屏幕”。</li>
                <li>开启“作为网页 App 打开”，再点击“添加”。</li>
              </ol>
            </div>
          ) : null}

          {["manual", "cancelled", "error"].includes(pwaInstall.state.status) &&
          pwaInstall.state.environment === "ios-other" ? (
            <div className="rounded-[18px] bg-secondary/40 p-4 text-sm leading-6 text-foreground/80">
              <p className="font-black text-foreground">当前浏览器暂不支持站内一键安装</p>
              <p className="mt-1.5">
                请复制网站地址并用 Safari 打开，再选择“分享 → 添加到主屏幕 → 作为网页 App 打开”。
              </p>
            </div>
          ) : null}

          {["manual", "cancelled", "error"].includes(pwaInstall.state.status) &&
          pwaInstall.state.environment === "android" ? (
            <div className="rounded-[18px] bg-secondary/40 p-4 text-sm leading-6 text-foreground/80">
              <p className="font-black text-foreground">当前浏览器暂不支持站内一键安装</p>
              <p className="mt-1.5">
                请先检查浏览器菜单中是否有“添加到桌面”“添加到主屏幕”或“创建快捷方式”。不同浏览器的名称和位置可能不同。
              </p>
              <p className="mt-1.5">
                如果菜单里没有这些入口，请复制网站地址，改用 Chrome 或 Edge 打开当前网站 安装。
              </p>
            </div>
          ) : null}

          {["manual", "cancelled", "error"].includes(pwaInstall.state.status) &&
          pwaInstall.state.environment === "desktop" ? (
            <div className="rounded-[18px] bg-secondary/40 p-4 text-sm leading-6 text-foreground/80">
              <p className="font-black text-foreground">当前浏览器暂不支持站内一键安装</p>
              <p className="mt-1.5">
                请先检查浏览器菜单中是否有“安装应用”“添加到桌面”或“创建快捷方式”。不同浏览器的名称和位置可能不同。
              </p>
              <p className="mt-1.5">
                如果没有安装入口，请复制网站地址，改用 Chrome 或 Edge 打开当前网站。
              </p>
            </div>
          ) : null}

          {pwaInstall.state.message ? (
            <p className="rounded-[14px] border border-border/60 px-3 py-2.5 text-xs leading-5 text-muted-foreground">
              {pwaInstall.state.message}
            </p>
          ) : null}

          {["manual", "cancelled", "error"].includes(pwaInstall.state.status) ? (
            <div className="grid gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-12 rounded-[16px]"
                onClick={() => void copyInstallationAddress()}
              >
                {installCopyStatus === "copied" ? (
                  <Check className="size-4" />
                ) : (
                  <Copy className="size-4" />
                )}
                {installCopyStatus === "copied" ? "网站地址已复制" : "复制网站地址"}
              </Button>
              {installCopyStatus === "error" ? (
                <p className="px-1 text-xs leading-5 text-destructive">
                  自动复制失败，请手动输入浏览器地址栏中的当前网址。
                </p>
              ) : null}
            </div>
          ) : null}

          <p className="px-1 text-xs leading-5 text-muted-foreground">
            当前安装版仍需联网使用，不会离线保存私信、通知或账号数据。
          </p>
        </div>
      </MockSheet>

      <MockSheet
        open={sheetOpen === "account"}
        title="账号与安全"
        description="管理登录邮箱、密码与账号安全。"
        onClose={() => setSheetOpen(null)}
      >
        <div className="grid gap-3">
          <div className="rounded-[18px] bg-secondary/35 p-4">
            <p className="text-xs text-muted-foreground">登录邮箱</p>
            <p className="mt-1 break-all text-sm font-semibold">
              {account?.email ?? "暂未绑定邮箱"}
            </p>
          </div>
          <div className="rounded-[18px] bg-secondary/35 p-4">
            <p className="text-xs text-muted-foreground">认证状态</p>
            <p className="mt-1 text-sm font-semibold">
              {account?.emailVerified
                ? "登录邮箱已验证 · 校园身份需人工审核"
                : "登录邮箱待验证"}
            </p>
          </div>
          <Button asChild className="h-12 rounded-[14px]">
            <Link href="/settings/security">修改密码</Link>
          </Button>
          <p className="text-xs leading-5 text-muted-foreground">
            修改密码后，其他设备上的旧会话可能需要重新登录。
          </p>
        </div>
      </MockSheet>

      <MockSheet
        open={sheetOpen === "privacy"}
        title="隐私设置"
        description={
          databaseBackend
            ? "保存后会同步影响公开主页、关注和私信权限。"
            : "保存后会影响当前浏览器里的公开主页和私信入口。"
        }
        onClose={() => setSheetOpen(null)}
        footer={
          <Button
            type="button"
            className="h-12 w-full rounded-[16px]"
            onClick={() => void savePrivacy()}
          >
            保存隐私设置
          </Button>
        }
      >
        <div className="grid gap-3">
          <label className="grid gap-1.5 text-sm font-semibold">
            谁能私信我
            <CustomSelect
              value={privacyDraft.dmPermission}
              ariaLabel="谁能私信我"
              options={[
                { value: "everyone", label: "所有人" },
                { value: "following", label: "我关注的人" },
                { value: "sameCircle", label: "同圈子成员" },
                { value: "none", label: "不允许" },
              ]}
              onChange={(next) =>
                setPrivacyDraft((current) => ({
                  ...current,
                  dmPermission: next as DmPermission,
                }))
              }
            />
          </label>

          <label className="grid gap-1.5 text-sm font-semibold">
            谁能看我的动态
            <CustomSelect
              value={privacyDraft.profileVisibility}
              ariaLabel="谁能看我的动态"
              options={[
                { value: "public", label: "所有人" },
                { value: "followers", label: "关注我的人" },
                { value: "private", label: "仅自己" },
              ]}
              onChange={(next) =>
                setPrivacyDraft((current) => ({
                  ...current,
                  profileVisibility: next as ProfileVisibility,
                }))
              }
            />
          </label>

          <label className="grid gap-1.5 text-sm font-semibold">
            谁能关注我
            <CustomSelect
              value={privacyDraft.followPermission}
              ariaLabel="谁能关注我"
              options={[
                { value: "everyone", label: "所有人" },
                { value: "sameCircle", label: "同圈子成员" },
                { value: "none", label: "不允许" },
              ]}
              onChange={(next) =>
                setPrivacyDraft((current) => ({
                  ...current,
                  followPermission: next as PrivacySettings["followPermission"],
                }))
              }
            />
          </label>

          {renderPrivacySwitch("展示我的圈子", "showCircles")}
          {renderPrivacySwitch("展示我的动态", "showPosts")}
          {renderPrivacySwitch("展示我的获赞数", "showLikes")}
          {renderPrivacySwitch("展示徽章等级", "showBadges")}
          <div className="rounded-[14px] bg-secondary/35 p-3 text-xs leading-5 text-muted-foreground">身份认证状态会固定显示在公开昵称旁；树洞等匿名内容不会展示身份标识。</div>

          <p className="mt-2 px-1 text-xs font-black text-foreground/60">
            资料展示控制
          </p>
          {renderPrivacySwitch("展示学院", "showCollege")}
          {renderPrivacySwitch("展示年级", "showYear")}
          {renderPrivacySwitch("展示专业", "showMajor")}
          {renderPrivacySwitch("展示当前地区", "showCurrentRegion")}
          {renderPrivacySwitch("展示常用校区", "showCampusLocation")}
          {renderPrivacySwitch("展示性别", "showGender")}
          {renderPrivacySwitch("展示年龄", "showAge")}
          {renderPrivacySwitch("展示常用语言", "showLanguages")}
          {renderPrivacySwitch("展示交友目的", "showSocialGoal")}
          {renderPrivacySwitch("展示关注数", "showFollowingCount")}
          {renderPrivacySwitch("展示粉丝数", "showFollowerCount")}
          <p className="mt-2 px-1 text-xs font-black text-foreground/60">
            关系列表访问
          </p>
          {renderRelationshipListVisibility("谁能看我关注的人", "following")}
          {renderRelationshipListVisibility("谁能看我的粉丝", "followers")}
          <p className="px-1 text-xs leading-5 text-muted-foreground">
            数量展示和人员名单权限彼此独立；屏蔽关系始终不可查看。
          </p>
        </div>
      </MockSheet>

      <MockSheet
        open={sheetOpen === "appearance"}
        title="信息流布局"
        description="只调整首页内容排列，不影响主题颜色。"
        onClose={() => setSheetOpen(null)}
        footer={
          <Button
            type="button"
            className="h-12 w-full rounded-[16px]"
            onClick={applyAppearance}
          >
            应用设置
          </Button>
        }
      >
        <div className="grid gap-6">
          <section className="grid gap-3">
            <h3 className="text-base font-black">布局模式</h3>
            <div className="grid grid-cols-2 gap-3">
              {layoutChoices.map((item) => {
                const selected = item.key === draftLayout;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={cn(
                      "tap-feedback rounded-[20px] border bg-background p-4 text-left",
                      selected
                        ? "border-primary bg-primary/5 shadow-[var(--glow)]"
                        : "border-border/70",
                    )}
                    onClick={() => setDraftLayout(item.key)}
                  >
                    <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-primary">
                      {selected ? <Check className="size-5" /> : null}
                    </span>
                    <span className="mt-4 block text-base font-black">
                      {item.label}
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">
                      {item.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </MockSheet>

      <MockSheet
        open={sheetOpen === "blocked-users"}
        title="黑名单管理"
        description={
          databaseBackend
            ? "解除后，对方内容、评论和私信入口会在当前账号恢复。"
            : "解除后，对方内容、评论和私信入口会在当前浏览器恢复。"
        }
        onClose={() => setSheetOpen(null)}
      >
        {blockedUsers.length > 0 ? (
          <div className="grid gap-3">
            {blockedUsers.map((user) => (
              <div
                key={user.id}
                className="theme-card flex min-w-0 items-center gap-3 rounded-[20px] p-3"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-black text-primary">
                  {user.initials}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black">{user.nickname}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {user.handle}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="shrink-0 rounded-full"
                  onClick={() => void handleUnblock(user.id)}
                >
                  解除
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <div className="theme-card rounded-[22px] p-5 text-center">
            <p className="text-base font-black">还没有拉黑用户</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              你拉黑的用户会在这里管理，解除后内容会恢复显示。
            </p>
          </div>
        )}
      </MockSheet>

      <MockSheet
        open={sheetOpen === "feed-preferences"}
        title="信息流偏好"
        description="静音内容只是不在大厅推荐；手动进入圈子或功能圈仍然可以看到。"
        onClose={() => setSheetOpen(null)}
      >
        <div className="grid gap-4">
          <div className="rounded-[18px] bg-secondary/35 p-3 text-xs leading-5 text-muted-foreground">
            隐藏功能圈会从圈子入口隐藏；静音内容只影响大厅推荐；拉黑用户会在当前视角全站隐藏对方内容。
          </div>

          <section className="grid gap-2">
            <h3 className="text-sm font-black">已静音来源</h3>
            {mutedSources.length > 0 ? (
              mutedSources.map((source) => {
                const circle = circles.find(
                  (item) => item.slug === source || item.name === source,
                );
                return (
                  <div
                    key={source}
                    className="theme-card flex min-w-0 items-center gap-3 rounded-[18px] p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-black">
                        {circle?.name ?? source}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        不再出现在大厅推荐，可手动进入查看
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      className="shrink-0 rounded-full"
                      onClick={() => void handleUnmute("source", source)}
                    >
                      恢复
                    </Button>
                  </div>
                );
              })
            ) : (
              <div className="theme-card rounded-[18px] p-4 text-sm text-muted-foreground">
                还没有静音来源。
              </div>
            )}
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-black">已静音内容类型</h3>
            {mutedTypes.length > 0 ? (
              mutedTypes.map((type) => (
                <div
                  key={type}
                  className="theme-card flex min-w-0 items-center gap-3 rounded-[18px] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black">
                      {contentTypeLabels[type] ?? type}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      该类型不再进入大厅推荐
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    className="shrink-0 rounded-full"
                    onClick={() => void handleUnmute("type", type)}
                  >
                    恢复
                  </Button>
                </div>
              ))
            ) : (
              <div className="theme-card rounded-[18px] p-4 text-sm text-muted-foreground">
                还没有静音内容类型。
              </div>
            )}
          </section>
        </div>
      </MockSheet>

      <MockSheet
        open={sheetOpen === "reports"}
        title="我的举报与反馈"
        description="举报会进入平台审核队列，你可以在这里回看处理进度。"
        onClose={() => setSheetOpen(null)}
      >
        <div className="grid gap-4">
          <div className="relative max-w-full overflow-hidden">
            <div className="no-scrollbar overflow-x-auto px-2 pr-8">
              <div className="flex w-max gap-2">
                {(["全部", "已收到", "处理中", "已处理", "未发现违规"] as const).map(
                  (item) => (
                    <button
                      key={item}
                      type="button"
                      className={cn(
                        "tap-feedback min-h-11 rounded-full px-4 py-2 text-sm font-bold",
                        reportFilter === item
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary/70 text-muted-foreground",
                      )}
                      onClick={() => setReportFilter(item)}
                    >
                      {item}
                    </button>
                  ),
                )}
              </div>
            </div>
            <span className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent" />
          </div>

          {databaseBackend && serverReports.isLoading ? (
            <div className="theme-card flex min-h-32 items-center justify-center rounded-[22px]">
              <LoaderCircle className="size-6 animate-spin text-primary" />
            </div>
          ) : databaseBackend && serverReports.isError ? (
            <div className="theme-card rounded-[22px] p-5 text-center">
              <p className="font-semibold">暂时无法读取举报记录</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-3 rounded-full"
                onClick={() => void serverReports.refetch()}
              >
                重新加载
              </Button>
            </div>
          ) : reportRecords.length > 0 ? (
            <div className="grid gap-3">
              {reportRecords.map((record) => (
                <article
                  key={record.id}
                  className="theme-card grid gap-3 rounded-[20px] p-4"
                >
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black">
                        {record.targetTitle}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {reportTargetLabels[
                          record.targetType as ReportTargetType
                        ] ?? record.targetType} · {formatRelativeTime(record.createdAt)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-secondary px-3 py-1 text-xs font-bold">
                      {record.status}
                    </span>
                  </div>
                  <p className="text-sm leading-6 text-muted-foreground">
                    原因：{record.reason}
                  </p>
                  <p className="rounded-[16px] bg-secondary/35 p-3 text-xs leading-5 text-muted-foreground">
                    {record.handlingNote ||
                      "平台已收到你的反馈，处理结果会保留在这里。"}
                  </p>
                  <p className="text-xs leading-5 text-muted-foreground">
                    处理状态由后续审核端更新；这里保留你的提交记录，不能自行修改审核结果。
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <div className="theme-card rounded-[22px] p-5 text-center">
              <p className="text-base font-black">还没有举报反馈</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                你举报的帖子、用户或功能圈内容会显示在这里。
              </p>
            </div>
          )}
        </div>
      </MockSheet>

      <HiddenFunctionCirclesSheet
        open={sheetOpen === "hidden-circles"}
        circles={hiddenFunctionCircles}
        onClose={() => setSheetOpen(null)}
        onRestore={(slug) => {
          const circle = hiddenFunctionCircles.find(
            (item) => item.slug === slug,
          );
          restoreHiddenCircle(slug);
          setSheetOpen(null);
          setDialog({
            title: "功能圈已恢复",
            description: `${circle?.name ?? "该功能圈"} 已重新显示在圈子页和我的圈子里。`,
          });
        }}
      />

      <MockDialog
        open={Boolean(dialog)}
        title={dialog?.title ?? ""}
        description={dialog?.description}
        onClose={() => setDialog(null)}
      >
        {dialog?.type === "about" ? (
          <div className="grid gap-3 text-sm leading-6">
            <div className="rounded-[16px] bg-secondary/35 p-3">
              校园同学圈是面向广外同学的非官方校园社区，不代表学校官方或授权平台。
            </div>
            <div className="rounded-[16px] bg-secondary/35 p-3">
              二手、跑腿等功能只帮助同学发布信息和建立联系，平台不提供支付、担保或赔付。
            </div>
            <div className="rounded-[16px] bg-secondary/35 p-3">
              我们重视真实身份边界、隐私最小化和友善交流；认证仅代表平台完成了相应事实核验。
            </div>
            <Button asChild variant="outline" className="w-full rounded-[13px]">
              <Link href="/community-guidelines" prefetch={false}>查看当前社区规范</Link>
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button asChild variant="outline" className="rounded-[13px]"><Link href="/terms" prefetch={false}>用户协议</Link></Button>
              <Button asChild variant="outline" className="rounded-[13px]"><Link href="/privacy" prefetch={false}>隐私政策</Link></Button>
              <Button asChild variant="outline" className="rounded-[13px]"><Link href="/minor-notice" prefetch={false}>未成年人说明</Link></Button>
              <Button asChild variant="outline" className="rounded-[13px]"><Link href="/data-requests" prefetch={false}>数据请求说明</Link></Button>
            </div>
          </div>
        ) : null}
      </MockDialog>
      <FeedbackEntry
        open={sheetOpen === "feedback"}
        onOpenChange={(open) => setSheetOpen(open ? "feedback" : null)}
      />
    </>
  );
}
