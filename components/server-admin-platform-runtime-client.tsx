"use client";

import { useMemo, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  History,
  LockKeyhole,
  RotateCcw,
  Wrench,
} from "lucide-react";

import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { CampusDateTimeField } from "@/components/ui/campus-date-field";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { platformRuntimeQueryKey } from "@/components/platform-runtime-provider";
import {
  platformRuntimeModeLabels,
  type PlatformRuntimeAdminResponse,
  type PlatformRuntimeMode,
} from "@/lib/platform-runtime";
import {
  isoToShanghaiLocalInput,
  shanghaiLocalInputToIso,
} from "@/lib/campus-time";
import { cn } from "@/lib/utils";

function errorMessage(error: unknown) {
  return error instanceof ApiClientError
    ? error.message
    : "平台状态保存失败，请刷新后重试。";
}

export function ServerAdminPlatformRuntimeClient() {
  const queryClient = useQueryClient();
  const [targetMode, setTargetMode] = useState<PlatformRuntimeMode | null>(null);
  const [reason, setReason] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [expectedRecoveryAt, setExpectedRecoveryAt] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rollbackOpen, setRollbackOpen] = useState(false);
  const [rollbackConfirmOpen, setRollbackConfirmOpen] = useState(false);
  const [rollbackReason, setRollbackReason] = useState("");
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["admin", "platform-runtime"],
    queryFn: () =>
      apiRequest<PlatformRuntimeAdminResponse>(
        "/api/admin/platform-runtime",
      ),
  });
  const update = useMutation({
    mutationFn: () => {
      if (!query.data || !targetMode) {
        throw new Error("Platform runtime state is not ready.");
      }
      const recoveryAtIso = expectedRecoveryAt
        ? shanghaiLocalInputToIso(expectedRecoveryAt)
        : null;
      if (expectedRecoveryAt && !recoveryAtIso) {
        throw new Error("预计恢复时间无效，请按北京时间重新选择。");
      }
      return apiRequest<PlatformRuntimeAdminResponse>(
        "/api/admin/platform-runtime",
        {
          method: "PATCH",
          body: JSON.stringify({
            operation: "update",
            mode: targetMode,
            reason: reason.trim(),
            announcement: announcement.trim(),
            expectedRecoveryAt: recoveryAtIso,
            expectedVersion: query.data.state.version,
            idempotencyKey: crypto.randomUUID(),
          }),
        },
      );
    },
    onSuccess: (result) => {
      queryClient.setQueryData(["admin", "platform-runtime"], result);
      void queryClient.invalidateQueries({
        queryKey: platformRuntimeQueryKey,
      });
      setNotice(
        result.state.mode === "maintenance"
          ? "维护模式已开启，普通业务访问和写入已由服务端停止。"
          : result.state.mode === "read_only"
            ? "只读模式已开启，浏览保持可用，普通业务写入已停止。"
          : "平台已恢复正常运行。",
      );
      setConfirmOpen(false);
      setTargetMode(null);
      setReason("");
      setAnnouncement("");
      setExpectedRecoveryAt("");
    },
    onError: (error) => {
      setNotice(errorMessage(error));
      setConfirmOpen(false);
    },
  });
  const rollback = useMutation({
    mutationFn: () => {
      if (!query.data) {
        throw new Error("Platform runtime state is not ready.");
      }
      return apiRequest<PlatformRuntimeAdminResponse>(
        "/api/admin/platform-runtime",
        {
          method: "PATCH",
          body: JSON.stringify({
            operation: "rollback",
            reason: rollbackReason.trim(),
            expectedVersion: query.data.state.version,
            idempotencyKey: crypto.randomUUID(),
          }),
        },
      );
    },
    onSuccess: (result) => {
      queryClient.setQueryData(["admin", "platform-runtime"], result);
      void queryClient.invalidateQueries({
        queryKey: platformRuntimeQueryKey,
      });
      setNotice(
        `已回滚为${platformRuntimeModeLabels[result.state.mode]}。`,
      );
      setRollbackConfirmOpen(false);
      setRollbackOpen(false);
      setRollbackReason("");
    },
    onError: (error) => {
      setNotice(errorMessage(error));
      setRollbackConfirmOpen(false);
    },
  });
  const state = query.data?.state;
  const registration = query.data?.registration;
  const historyItems = query.data?.history ?? [];
  const canSubmit = useMemo(
    () =>
      reason.trim().length >= 8 &&
      (targetMode === "normal" || announcement.trim().length >= 4),
    [announcement, reason, targetMode],
  );

  function openEditor(mode: PlatformRuntimeMode) {
    setTargetMode(mode);
    setReason("");
    setAnnouncement(mode === "normal" ? "" : state?.announcement ?? "");
    setExpectedRecoveryAt(
      mode === "maintenance"
        ? isoToShanghaiLocalInput(state?.expectedRecoveryAt ?? null)
        : "",
    );
  }

  if (query.isLoading) {
    return (
      <section
        className="h-72 animate-pulse rounded-[16px] border border-border/70 bg-card"
        aria-label="正在加载平台运行状态"
      />
    );
  }
  if (query.isError || !state || !registration) {
    return (
      <section className="rounded-[16px] border border-destructive/30 bg-card p-6 text-center">
        <p className="text-sm text-destructive">平台运行状态加载失败。</p>
        <Button
          type="button"
          variant="outline"
          className="mt-3"
          onClick={() => void query.refetch()}
        >
          重试
        </Button>
      </section>
    );
  }

  const maintenance = state.mode === "maintenance";
  const readOnly = state.mode === "read_only";
  const StatusIcon = maintenance
    ? Wrench
    : readOnly
      ? LockKeyhole
      : CheckCircle2;

  return (
    <div className="grid gap-5" data-testid="platform-runtime-panel">
      {notice ? (
        <p
          role="status"
          className="rounded-[12px] bg-primary/10 px-4 py-3 text-sm text-primary"
        >
          {notice}
        </p>
      ) : null}
      <section
        className={cn(
          "overflow-hidden rounded-[16px] border bg-card",
          maintenance
            ? "border-amber-300/70"
            : readOnly
              ? "border-violet-300/70"
              : "border-emerald-200/80",
        )}
      >
        <div
          className={cn(
            "flex flex-col gap-4 border-b px-5 py-5 sm:flex-row sm:items-start sm:justify-between",
            maintenance
              ? "border-amber-200 bg-amber-50/70 dark:bg-amber-950/15"
              : readOnly
                ? "border-violet-200 bg-violet-50/70 dark:bg-violet-950/20"
                : "border-emerald-100 bg-emerald-50/60 dark:bg-emerald-950/10",
          )}
        >
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-[12px] text-white",
                maintenance
                  ? "bg-amber-600"
                  : readOnly
                    ? "bg-violet-600"
                    : "bg-emerald-600",
              )}
            >
              <StatusIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-muted-foreground">
                当前平台状态
              </p>
              <h2 className="mt-1 text-xl font-semibold">
                {platformRuntimeModeLabels[state.mode]}
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {state.reason ||
                  "平台业务正常开放，当前没有生效中的全局限制。"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {state.mode === "normal" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={update.isPending || rollback.isPending}
                  onClick={() => openEditor("maintenance")}
                >
                  开启维护模式
                </Button>
                <Button
                  type="button"
                  disabled={update.isPending || rollback.isPending}
                  onClick={() => openEditor("read_only")}
                >
                  开启只读模式
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  disabled={update.isPending || rollback.isPending}
                  onClick={() => openEditor("normal")}
                >
                  {maintenance ? "关闭维护模式" : "关闭只读模式"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={update.isPending || rollback.isPending}
                  onClick={() =>
                    openEditor(maintenance ? "read_only" : "maintenance")
                  }
                >
                  切换为{maintenance ? "只读" : "维护"}模式
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="grid gap-4 px-5 py-5 sm:grid-cols-2 lg:grid-cols-5">
          <RuntimeFact
            label="新用户注册"
            value={registration.open ? "OPEN · 已开放" : "CLOSED · 已关闭"}
          />
          <RuntimeFact
            label="操作人"
            value={state.updatedBy?.nickname ?? "系统初始化"}
          />
          <RuntimeFact
            label="生效时间"
            value={new Date(state.updatedAt).toLocaleString("zh-CN")}
          />
          <RuntimeFact
            label="预计恢复"
            value={
              state.expectedRecoveryAt
                ? new Date(state.expectedRecoveryAt).toLocaleString("zh-CN")
                : "未设置"
            }
          />
          <RuntimeFact
            label="影响范围"
            value={
              state.affectedFeatures.length
                ? state.affectedFeatures.join("、")
                : "无"
            }
          />
        </div>
        {state.announcement ? (
          <div className="border-t border-border/60 px-5 py-4">
            <p className="text-xs font-semibold text-muted-foreground">
              {state.mode === "normal" ? "全站公告" : "用户公告"}
            </p>
            <p className="mt-1 whitespace-pre-line text-sm leading-6">{state.announcement}</p>
          </div>
        ) : null}
      </section>

      <section className="rounded-[16px] border border-border/70 bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b border-border/60 px-5 py-4">
          <History className="size-5 text-primary" />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">最近修改记录</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              保留操作人、前后状态、原因与时间。
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={
              historyItems.length === 0 ||
              update.isPending ||
              rollback.isPending
            }
            onClick={() => setRollbackOpen(true)}
          >
            <RotateCcw className="size-4" />
            回滚上一项设置
          </Button>
        </div>
        {historyItems.length ? (
          <div className="divide-y divide-border/60">
            {historyItems.map((item) => (
              <article
                key={item.id}
                className="grid gap-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_170px]"
              >
                <div>
                  <p className="text-sm font-semibold">
                    {platformRuntimeModeLabels[item.beforeMode]} →{" "}
                    {platformRuntimeModeLabels[item.afterMode]}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {item.reason}
                  </p>
                </div>
                <div className="text-xs text-muted-foreground sm:text-right">
                  <p>{item.actor.nickname}</p>
                  <time className="mt-1 block">
                    {new Date(item.createdAt).toLocaleString("zh-CN")}
                  </time>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            尚无平台模式修改记录
          </p>
        )}
      </section>

      <MockSheet
        open={Boolean(targetMode)}
        title={
          targetMode === "maintenance"
            ? "开启维护模式"
            : targetMode === "read_only"
              ? "开启只读模式"
              : "恢复正常运行"
        }
        description={
          targetMode === "maintenance"
            ? "普通页面将进入维护提示，业务 API 同时停止。管理员后台和恢复入口保持可用。"
            : targetMode === "read_only"
              ? "普通用户仍可浏览和登录，但发布、互动、消息与资源管理写入会由服务端停止。"
              : "平台级限制将同时关闭，普通业务立即恢复。"
        }
        surface="solid"
        onClose={() => {
          if (!update.isPending) setTargetMode(null);
        }}
        footer={
          <Button
            type="button"
            className="w-full"
            disabled={!canSubmit || update.isPending}
            onClick={() => setConfirmOpen(true)}
          >
            继续确认
          </Button>
        }
      >
        <div className="grid gap-4">
          <label className="grid gap-2 text-sm font-semibold">
            操作原因
            <Textarea
              value={reason}
              className="min-h-24"
              placeholder="至少 8 个字，说明为什么需要修改平台状态"
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {targetMode !== "normal" ? (
            <>
              <label className="grid gap-2 text-sm font-semibold">
                {targetMode === "maintenance" ? "维护公告" : "只读公告"}
                <Textarea
                  value={announcement}
                  className="min-h-24"
                  placeholder="面向普通用户说明当前情况"
                  onChange={(event) => setAnnouncement(event.target.value)}
                />
              </label>
              {targetMode === "maintenance" ? (
                <CampusDateTimeField
                  label="预计恢复时间（可选）"
                  value={expectedRecoveryAt}
                  description="按北京时间展示；留空表示暂不承诺具体恢复时间。"
                  onValueChange={setExpectedRecoveryAt}
                />
              ) : null}
            </>
          ) : null}
          <div className="flex items-start gap-3 rounded-[12px] bg-amber-50 p-3 text-xs leading-5 text-amber-900 dark:bg-amber-950/25 dark:text-amber-100">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>
              本操作会立即影响全站访问或恢复状态，保存后会写入不可由此页面修改的审计记录。
            </p>
          </div>
        </div>
      </MockSheet>

      <MockDialog
        open={confirmOpen}
        variant="confirm"
        title={
          targetMode === "maintenance"
            ? "确认开启维护模式？"
            : targetMode === "read_only"
              ? "确认开启只读模式？"
              : "确认恢复平台？"
        }
        description={
          targetMode === "maintenance"
            ? "普通用户将立即无法进入社区业务页面或调用业务 API。"
            : targetMode === "read_only"
              ? "普通用户可以继续浏览，但所有普通业务写入会立即停止。"
              : "普通用户将立即重新获得正常访问和写入能力。"
        }
        onClose={() => {
          if (!update.isPending) {
            setConfirmOpen(false);
          }
        }}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={update.isPending}
              onClick={() => setConfirmOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={update.isPending}
              onClick={() => update.mutate()}
            >
              {update.isPending ? "保存中..." : "确认执行"}
            </Button>
          </>
        }
      >
        <div className="rounded-[12px] bg-secondary/55 p-3 text-sm">
          <p className="font-semibold">影响范围</p>
          <p className="mt-1 leading-6 text-muted-foreground">
            {targetMode === "maintenance"
              ? "社区页面、公开数据读取、消息和普通业务写入"
              : targetMode === "read_only"
                ? "发布、评论、互动、消息、资料、上传、协作和资源管理写入"
                : "解除当前平台限制，恢复普通业务"}
          </p>
        </div>
        <p className="mt-4 text-xs leading-5 text-muted-foreground">
          确认后立即执行；系统将记录操作人、原因、变更前后状态和时间。
        </p>
      </MockDialog>

      <MockSheet
        open={rollbackOpen}
        title="回滚上一项设置"
        description={
          historyItems[0]
            ? `将从${platformRuntimeModeLabels[state.mode]}恢复为${platformRuntimeModeLabels[historyItems[0].beforeMode]}。`
            : "当前没有可回滚的记录。"
        }
        surface="solid"
        onClose={() => {
          if (!rollback.isPending) setRollbackOpen(false);
        }}
        footer={
          <Button
            type="button"
            className="w-full"
            disabled={
              rollbackReason.trim().length < 8 || rollback.isPending
            }
            onClick={() => setRollbackConfirmOpen(true)}
          >
            继续确认
          </Button>
        }
      >
        <div className="grid gap-4">
          <label className="grid gap-2 text-sm font-semibold">
            回滚原因
            <Textarea
              value={rollbackReason}
              className="min-h-24"
              placeholder="至少 8 个字，说明为什么需要回滚上一项设置"
              onChange={(event) => setRollbackReason(event.target.value)}
            />
          </label>
          <div className="rounded-[12px] bg-secondary/55 p-3 text-sm">
            <p className="font-semibold">将恢复的状态</p>
            <p className="mt-1 leading-6 text-muted-foreground">
              {historyItems[0]
                ? `${platformRuntimeModeLabels[historyItems[0].beforeMode]}：${
                    historyItems[0].beforeReason || "无额外限制"
                  }`
                : "无可用历史"}
            </p>
          </div>
        </div>
      </MockSheet>

      <MockDialog
        open={rollbackConfirmOpen}
        variant="confirm"
        title="确认回滚平台设置？"
        description="回滚会立即改变全站运行状态，并作为一条新的审计记录保存。"
        onClose={() => {
          if (!rollback.isPending) {
            setRollbackConfirmOpen(false);
          }
        }}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={rollback.isPending}
              onClick={() => setRollbackConfirmOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={rollback.isPending}
              onClick={() => rollback.mutate()}
            >
              {rollback.isPending ? "回滚中..." : "确认回滚"}
            </Button>
          </>
        }
      >
        <p className="mt-4 text-xs leading-5 text-muted-foreground">
          确认后立即执行；系统会保留新的审计记录，便于继续追踪或再次回滚。
        </p>
      </MockDialog>
    </div>
  );
}

function RuntimeFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-sm leading-5">{value}</p>
    </div>
  );
}
