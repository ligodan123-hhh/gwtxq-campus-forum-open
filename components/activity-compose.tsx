"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CalendarPlus, LoaderCircle } from "lucide-react";

import { ACTIVITY_CATEGORY_LABELS } from "@/lib/activity-display";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const CATEGORY_OPTIONS = Object.entries(ACTIVITY_CATEGORY_LABELS).map(([value, label]) => ({
  value,
  label,
}));

const MODE_OPTIONS = [
  { value: "offline", label: "线下" },
  { value: "online", label: "线上" },
  { value: "hybrid", label: "线上 + 线下" },
];

type CreatedActivity = { activity: { id: string } };

function toLocalInput(date: Date): string {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function fromLocalInput(value: string): string {
  if (!value) return "";
  // datetime-local carries no zone. The field is labelled Beijing time, so pin
  // +08:00 instead of trusting the visitor's browser time zone.
  const parsed = new Date(`${value}:00+08:00`);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

export function ActivityCompose() {
  const router = useRouter();
  const now = new Date();
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("other");
  const [mode, setMode] = useState("offline");
  const [locationName, setLocationName] = useState("");
  const [locationDetail, setLocationDetail] = useState("");
  const [startAt, setStartAt] = useState(toLocalInput(new Date(now.getTime() + 72 * 3_600_000)));
  const [endAt, setEndAt] = useState(toLocalInput(new Date(now.getTime() + 76 * 3_600_000)));
  const [signupOpenAt, setSignupOpenAt] = useState(toLocalInput(now));
  const [signupCloseAt, setSignupCloseAt] = useState(
    toLocalInput(new Date(now.getTime() + 48 * 3_600_000)),
  );
  const [capacity, setCapacity] = useState("");
  const [waitlistEnabled, setWaitlistEnabled] = useState(true);
  const [requireVerified, setRequireVerified] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(apSubmit: boolean) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await apiRequest<CreatedActivity>("/api/activities", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          summary: summary.trim(),
          body: body.trim(),
          category,
          mode,
          locationName: locationName.trim(),
          locationDetail: locationDetail.trim() || undefined,
          startAt: fromLocalInput(startAt),
          endAt: fromLocalInput(endAt),
          signupOpenAt: fromLocalInput(signupOpenAt),
          signupCloseAt: fromLocalInput(signupCloseAt),
          capacity: capacity.trim() ? Number(capacity.trim()) : null,
          waitlistEnabled,
          requireVerified,
          submit: apSubmit,
        }),
      });
      router.push(`/activities/${created.activity.id}`);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof ApiClientError ? caught.message : "发起活动失败，请稍后重试。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-[680px] px-4 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] pt-4 sm:px-5 sm:pt-8">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">发起活动</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          线下活动免费，发布前需要在校身份认证；提交后由管理员审核。
        </p>
      </header>

      <form
        className="mt-4 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(true);
        }}
      >
        <label className="block text-sm font-medium">
          活动名称
          <Input
            className="mt-1.5 min-h-11"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            placeholder="例如：周末大学城外环慢跑"
            required
          />
        </label>

        <label className="block text-sm font-medium">
          一句话介绍
          <Input
            className="mt-1.5 min-h-11"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            maxLength={200}
            placeholder="例如：沿外环慢跑一圈，配速随缘"
            required
          />
        </label>

        <label className="block text-sm font-medium">
          活动详情
          <Textarea
            className="mt-1.5 min-h-28"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={5000}
            placeholder="集合方式、流程、需要带什么…"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            类型
            <CustomSelect
              className="mt-1.5"
              value={category}
              options={CATEGORY_OPTIONS}
              onChange={setCategory}
              ariaLabel="活动类型"
            />
          </label>
          <label className="block text-sm font-medium">
            形式
            <CustomSelect
              className="mt-1.5"
              value={mode}
              options={MODE_OPTIONS}
              onChange={setMode}
              ariaLabel="活动形式"
            />
          </label>
        </div>

        <label className="block text-sm font-medium">
          地点
          <Input
            className="mt-1.5 min-h-11"
            value={locationName}
            onChange={(event) => setLocationName(event.target.value)}
            maxLength={120}
            placeholder="例如：大学城中心湖公园"
            required={mode !== "online"}
          />
        </label>

        <label className="block text-sm font-medium">
          详细地点（仅报名成功的同学可见）
          <Input
            className="mt-1.5 min-h-11"
            value={locationDetail}
            onChange={(event) => setLocationDetail(event.target.value)}
            maxLength={200}
            placeholder="例如：东门石狮子旁边，穿蓝色外套"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            开始时间
            <Input
              type="datetime-local"
              className="mt-1.5 min-h-11"
              value={startAt}
              onChange={(event) => setStartAt(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            结束时间
            <Input
              type="datetime-local"
              className="mt-1.5 min-h-11"
              value={endAt}
              onChange={(event) => setEndAt(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            报名开始
            <Input
              type="datetime-local"
              className="mt-1.5 min-h-11"
              value={signupOpenAt}
              onChange={(event) => setSignupOpenAt(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            报名截止（不晚于开始时间）
            <Input
              type="datetime-local"
              className="mt-1.5 min-h-11"
              value={signupCloseAt}
              onChange={(event) => setSignupCloseAt(event.target.value)}
              required
            />
          </label>
        </div>

        <label className="block text-sm font-medium">
          名额上限（留空表示不限）
          <Input
            type="number"
            min={1}
            max={5000}
            className="mt-1.5 min-h-11"
            value={capacity}
            onChange={(event) => setCapacity(event.target.value)}
            placeholder="例如：20"
          />
        </label>

        <div className="space-y-2 rounded-[18px] border border-border/60 bg-card p-3.5">
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>名额满后开放候补（自动补位）</span>
            <input
              type="checkbox"
              className="size-5 accent-[hsl(var(--primary))]"
              checked={waitlistEnabled}
              onChange={(event) => setWaitlistEnabled(event.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>仅限已完成在校认证的同学报名</span>
            <input
              type="checkbox"
              className="size-5 accent-[hsl(var(--primary))]"
              checked={requireVerified}
              onChange={(event) => setRequireVerified(event.target.checked)}
            />
          </label>
        </div>

        {error ? (
          <p className="rounded-[14px] bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 rounded-full"
            disabled={busy}
            onClick={() => void submit(false)}
          >
            存为草稿
          </Button>
          <Button type="submit" className={cn("min-h-11 flex-1 rounded-full")} disabled={busy}>
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <CalendarPlus className="size-4" />}
            提交审核
          </Button>
        </div>
      </form>
    </main>
  );
}