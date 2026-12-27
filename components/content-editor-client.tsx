"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  Trash2,
} from "lucide-react";

import { MediaImage } from "@/components/media-image";
import { CampusRealLifePublishFields } from "@/components/campus-real-life-publish-fields";
import {
  EditorChoiceGroup,
  EditorField,
  EditorSection,
  EditorStickyActions,
} from "@/components/mobile-editor";
import { MobileShell } from "@/components/mobile-shell";
import { MockDialog } from "@/components/mock-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMockStore } from "@/hooks/use-mock-store";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { CampusPlaceViewModel } from "@/lib/campus-places";
import {
  normalizeBuddyCategory,
  normalizeHelpCategory,
  normalizeHelpUrgency,
} from "@/lib/campus-real-life";
import {
  isoToShanghaiLocalInput,
  shanghaiLocalInputToIso,
} from "@/lib/campus-time";
import {
  createContentEditPolicy,
  inferManagedContentType,
  MANAGED_CONTENT_TYPE_LABELS,
  type ContentEditPolicy,
  type EditableContentField,
  type ManagedContentType,
} from "@/lib/content-management";
import type { ContentRemoteMedia, ServerFeedItem } from "@/lib/community/types";
import { deleteMediaBlob, uploadMediaFiles } from "@/lib/media-repository";
import type { MediaAsset } from "@/lib/media-types";
import { sanitizeInternalHref } from "@/lib/navigation";
import {
  getFunctionPostStatus,
  getMyFeedItems,
  getTaskCenterItems,
  type MockFunctionPost,
} from "@/lib/mock-store";
import { compressImageForUpload, uploadServerImage } from "@/lib/server-media-client";
import { cn } from "@/lib/utils";

type EditorForm = {
  title: string;
  body: string;
  tags: string;
  featureData: Record<string, string | number | boolean | string[] | undefined>;
  campusPlaceId: string | null;
  campusPlaceLabel: string;
};

type WorkflowSummary = {
  id: string;
  entityId?: string;
  status: string;
  post: { id: string };
};

type PendingServerFile = { file: File; url: string };

const categoryOptions: Partial<Record<ManagedContentType, string[]>> = {
  market: ["教材资料", "数码产品", "宿舍好物", "服饰鞋包", "其他"],
  skills: ["游戏陪玩", "PPT", "美工修图", "英语口语", "编程答疑", "摄影"],
  lost: ["校园卡", "雨伞", "耳机", "证件", "书本", "其他"],
  treehole: ["想倾诉", "求建议", "有点开心", "有点难过", "随便说说"],
};

function stringValue(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function numberValue(value: unknown, fallback = 2) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function splitTags(value: string) {
  return value
    .split(/[，,、#\s]+/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 10);
}

function fieldLock(policy: ContentEditPolicy, field: EditableContentField) {
  return policy.lockedFields[field];
}

function LockedHint({ reason }: { reason?: string }) {
  if (!reason) return null;
  return (
    <p className="mt-1 flex items-start gap-1.5 text-[11px] leading-5 text-amber-700 dark:text-amber-300">
      <LockKeyhole className="mt-0.5 size-3.5 shrink-0" />
      {reason}
    </p>
  );
}

function ChoiceField({
  label,
  value,
  options,
  onChange,
  lockedReason,
}: {
  label: string;
  value: string;
  options: Array<string | { value: string; label: string }>;
  onChange: (value: string) => void;
  lockedReason?: string;
}) {
  const normalizedOptions = options.map((option) =>
    typeof option === "string" ? { value: option, label: option } : option,
  );
  const normalized = normalizedOptions.some((option) => option.value === value)
    ? value
    : normalizedOptions[0].value;
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{label}</p>
      <div className={cn(lockedReason && "pointer-events-none opacity-65")}>
        <EditorChoiceGroup
          value={normalized}
          options={normalizedOptions}
          onChange={onChange}
          columns={options.length <= 4 ? Math.min(options.length, 4) as 2 | 3 | 4 : 3}
          ariaLabel={label}
        />
      </div>
      <LockedHint reason={lockedReason} />
    </div>
  );
}

function FeatureFields({
  type,
  form,
  policy,
  onChange,
  campusPlaceId,
  campusPlaceLabel,
  onPlaceChange,
  hasWorkflow,
}: {
  type: ManagedContentType;
  form: EditorForm;
  policy: ContentEditPolicy;
  onChange: (key: string, value: string | number | boolean | string[]) => void;
  campusPlaceId: string | null;
  campusPlaceLabel: string;
  onPlaceChange: (place: CampusPlaceViewModel | null) => void;
  hasWorkflow: boolean;
}) {
  const data = form.featureData;
  const lockedInput = (field: EditableContentField) => ({
    disabled: Boolean(fieldLock(policy, field)),
    className: cn(
      "h-12 rounded-[15px]",
      fieldLock(policy, field) && "cursor-not-allowed bg-secondary/55 text-muted-foreground",
    ),
  });

  if (type === "market") {
    return (
      <>
        <ChoiceField label="分类" value={stringValue(data.category, "其他")} options={categoryOptions.market!} onChange={(value) => onChange("category", value)} />
        <ChoiceField label="成色" value={stringValue(data.condition, "九成新")} options={["全新", "九成新", "八成新", "有使用痕迹"]} onChange={(value) => onChange("condition", value)} lockedReason={fieldLock(policy, "condition")} />
        <div className="grid grid-cols-2 gap-3">
          <EditorField label="价格" hint="必填">
            <Input {...lockedInput("price")} value={stringValue(data.price)} placeholder="例如 ¥48" onChange={(event) => onChange("price", event.target.value)} />
            <LockedHint reason={fieldLock(policy, "price")} />
          </EditorField>
          <EditorField label="原价" hint="可选">
            <Input {...lockedInput("originalPrice")} value={stringValue(data.originalPrice)} placeholder="例如 ¥89" onChange={(event) => onChange("originalPrice", event.target.value)} />
            <LockedHint reason={fieldLock(policy, "originalPrice")} />
          </EditorField>
        </div>
        <EditorField label="面交区域">
          <Input {...lockedInput("location")} value={stringValue(data.location)} placeholder="例如 图书馆正门" onChange={(event) => onChange("location", event.target.value)} />
          <LockedHint reason={fieldLock(policy, "location")} />
        </EditorField>
      </>
    );
  }

  if (type === "errand") {
    const stringFields = Object.fromEntries(
      Object.entries(data).flatMap(([key, value]) =>
        typeof value === "string" || typeof value === "number"
          ? [[key, String(value)]]
          : [],
      ),
    );
    return (
      <CampusRealLifePublishFields
        type="errand"
        fields={stringFields}
        campusPlaceId={campusPlaceId}
        campusPlaceLabel={campusPlaceLabel}
        onFieldsChange={(patch) => Object.entries(patch).forEach(([key, value]) => onChange(key, value))}
        onPlaceChange={onPlaceChange}
        disabledFields={hasWorkflow
          ? ["helpType", "campusPlaceId", "urgency", "reward", "locationNote"]
          : []}
      />
    );
  }

  if (type === "skills") {
    return (
      <>
        <ChoiceField label="服务类型" value={stringValue(data.serviceType, "英语口语")} options={categoryOptions.skills!} onChange={(value) => onChange("serviceType", value)} />
        <ChoiceField label="服务方式" value={stringValue(data.serviceMode, "线上")} options={["线上", "线下", "均可"]} onChange={(value) => onChange("serviceMode", value)} lockedReason={fieldLock(policy, "serviceMode")} />
        <div className="grid grid-cols-2 gap-3">
          <EditorField label="参考方式"><Input {...lockedInput("price")} value={stringValue(data.price)} placeholder="例如 20 元/小时" onChange={(event) => onChange("price", event.target.value)} /><LockedHint reason={fieldLock(policy, "price")} /></EditorField>
          <EditorField label="可约时间"><Input {...lockedInput("availableTime")} value={stringValue(data.availableTime)} placeholder="例如 周末下午" onChange={(event) => onChange("availableTime", event.target.value)} /><LockedHint reason={fieldLock(policy, "availableTime")} /></EditorField>
        </div>
      </>
    );
  }

  if (type === "buddy") {
    const stringFields = Object.fromEntries(
      Object.entries(data).flatMap(([key, value]) =>
        typeof value === "string" || typeof value === "number"
          ? [[key, String(value)]]
          : [],
      ),
    );
    return (
      <CampusRealLifePublishFields
        type="buddy"
        fields={stringFields}
        campusPlaceId={campusPlaceId}
        campusPlaceLabel={campusPlaceLabel}
        onFieldsChange={(patch) => Object.entries(patch).forEach(([key, value]) => onChange(key, value))}
        onPlaceChange={onPlaceChange}
        disabledFields={hasWorkflow ? ["targetPeople"] : []}
        changeNotice={hasWorkflow
          ? "活动时间或集合地点修改后，已加入成员会收到站内通知；请同时在小队聊天中说明。"
          : undefined}
      />
    );
  }

  if (type === "lost") {
    return (
      <>
        <ChoiceField label="信息类型" value={stringValue(data.kind, "lost")} options={[{ value: "lost", label: "我丢了" }, { value: "found", label: "我捡到" }]} onChange={(value) => onChange("kind", value)} lockedReason={fieldLock(policy, "kind")} />
        <ChoiceField label="物品分类" value={stringValue(data.itemType, "其他")} options={categoryOptions.lost!} onChange={(value) => onChange("itemType", value)} lockedReason={fieldLock(policy, "itemType")} />
        <EditorField label="地点"><Input {...lockedInput("location")} value={stringValue(data.location)} onChange={(event) => onChange("location", event.target.value)} /><LockedHint reason={fieldLock(policy, "location")} /></EditorField>
        <EditorField label="丢失或拾到时间"><Input {...lockedInput("happenedAt")} value={stringValue(data.happenedAt)} onChange={(event) => onChange("happenedAt", event.target.value)} /><LockedHint reason={fieldLock(policy, "happenedAt")} /></EditorField>
      </>
    );
  }

  if (type === "treehole") {
    return <ChoiceField label="此刻更像" value={stringValue(data.mood, "随便说说")} options={categoryOptions.treehole!} onChange={(value) => onChange("mood", value)} />;
  }

  return null;
}

export function ContentEditorClient({
  contentId,
  databaseMode,
}: {
  contentId: string;
  databaseMode: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const {
    state,
    updatePost,
    updateFunctionPost,
  } = useMockStore();
  const fromHref = sanitizeInternalHref(searchParams.get("from")) ?? "/creator-center";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingFilesRef = useRef<PendingServerFile[]>([]);
  const [form, setForm] = useState<EditorForm | null>(null);
  const [initialSnapshot, setInitialSnapshot] = useState("");
  const [localMedia, setLocalMedia] = useState<MediaAsset[]>([]);
  const [serverMedia, setServerMedia] = useState<ContentRemoteMedia[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingServerFile[]>([]);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const postQuery = useQuery({
    queryKey: ["post", contentId, "edit"],
    queryFn: () => apiRequest<ServerFeedItem>(`/api/posts/${contentId}`),
    enabled: databaseMode,
  });
  const errandQuery = useQuery({
    queryKey: ["tasks", "errand", contentId, "edit-policy"],
    queryFn: () => apiRequest<WorkflowSummary[]>(`/api/workflows/errand?postId=${encodeURIComponent(contentId)}`),
    enabled: databaseMode,
  });
  const completionQuery = useQuery({
    queryKey: ["tasks", "completions", contentId, "edit-policy"],
    queryFn: () => apiRequest<WorkflowSummary[]>(`/api/workflows/completions?postId=${encodeURIComponent(contentId)}`),
    enabled: databaseMode,
  });
  const mockItem = useMemo(
    () => getMyFeedItems(state, state.profile.id).find((item) => item.detailId === contentId),
    [contentId, state],
  );
  const rawItem = databaseMode ? postQuery.data : mockItem;
  const type = rawItem
    ? inferManagedContentType(databaseMode ? { type: (rawItem as ServerFeedItem).type } : rawItem)
    : "daily";
  const sourceName = databaseMode
    ? (postQuery.data?.circle?.name ?? MANAGED_CONTENT_TYPE_LABELS[type])
    : mockItem?.source ?? MANAGED_CONTENT_TYPE_LABELS[type];
  const rawStatus = databaseMode
    ? postQuery.data?.status ?? "active"
    : mockItem?.featureType
      ? getFunctionPostStatus(state, mockItem as MockFunctionPost)
      : mockItem?.status ?? "active";
  const mockTaskCount = useMemo(
    () => Object.values(getTaskCenterItems(state, state.profile.id)).flat().filter((item) => item.id === contentId).length,
    [contentId, state],
  );
  const buddyParticipants = !databaseMode && type === "buddy"
    ? Math.max(0, numberValue((mockItem as MockFunctionPost | undefined)?.functionData?.currentPeople, 1) - 1)
    : 0;
  const serverTaskCount = [...(errandQuery.data ?? []), ...(completionQuery.data ?? [])].filter((workflow) => workflow.status !== "cancelled").length;
  const policy = createContentEditPolicy({
    type,
    status: rawStatus,
    hasWorkflow: databaseMode ? serverTaskCount > 0 : mockTaskCount > 0 || buddyParticipants > 0,
  });

  useEffect(() => {
    if (!rawItem) return;
    const server = databaseMode ? rawItem as ServerFeedItem : null;
    const local = databaseMode ? null : rawItem as typeof mockItem;
    const rawFeatureData = {
      ...(server?.featureData ?? (local as MockFunctionPost | null)?.functionData ?? {}),
    } as EditorForm["featureData"];
    if (type === "errand") {
      rawFeatureData.helpType = normalizeHelpCategory(
        rawFeatureData.helpType ?? rawFeatureData.category ?? rawFeatureData.taskType,
      );
      rawFeatureData.urgency = normalizeHelpUrgency(rawFeatureData.urgency);
    }
    if (type === "buddy") {
      rawFeatureData.buddyType = normalizeBuddyCategory(
        rawFeatureData.buddyType ?? rawFeatureData.category,
      );
      rawFeatureData.startsAt = isoToShanghaiLocalInput(stringValue(rawFeatureData.startsAt));
      rawFeatureData.endsAt = isoToShanghaiLocalInput(stringValue(rawFeatureData.endsAt));
    }
    const featureCampusPlaceId = stringValue(rawFeatureData.campusPlaceId) || null;
    const next: EditorForm = {
      title: server?.title ?? local?.title ?? "",
      body: server?.body || server?.summary || local?.excerpt || "",
      tags: (server?.tags ?? local?.tags ?? []).join(" "),
      featureData: rawFeatureData,
      campusPlaceId: server?.campusPlace?.id ?? featureCampusPlaceId,
      campusPlaceLabel:
        server?.campusPlace?.canonicalName ??
        stringValue(rawFeatureData.location) ??
        local?.locationLabel ??
        "",
    };
    setForm(next);
    setServerMedia(server?.media ?? []);
    setLocalMedia((local?.mediaAssetIds ?? []).flatMap((id) => state.mediaAssets[id] ? [state.mediaAssets[id]] : []));
    setPendingFiles([]);
    setInitialSnapshot(JSON.stringify({ form: next, media: server?.media.map((item) => item.id) ?? local?.mediaAssetIds ?? [] }));
  }, [contentId, databaseMode, rawItem?.id, type]);

  useEffect(() => {
    pendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);

  useEffect(
    () => () => pendingFilesRef.current.forEach((item) => URL.revokeObjectURL(item.url)),
    [],
  );

  const currentSnapshot = form
    ? JSON.stringify({
        form,
        media: databaseMode
          ? [...serverMedia.map((item) => item.id), ...pendingFiles.map((item) => item.file.name)]
          : localMedia.map((item) => item.id),
      })
    : "";
  const dirty = Boolean(form && initialSnapshot && currentSnapshot !== initialSnapshot);

  function changeFeature(key: string, value: string | number | boolean | string[]) {
    setForm((current) => current ? { ...current, featureData: { ...current.featureData, [key]: value } } : current);
  }

  function requestLeave() {
    if (dirty) setLeaveOpen(true);
    else router.push(fromHref);
  }

  async function addMedia(files: FileList | null) {
    if (!files?.length) return;
    const accepted = Array.from(files).filter((file) => ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type));
    const remaining = 9 - (databaseMode ? serverMedia.length + pendingFiles.length : localMedia.length);
    if (remaining <= 0) return;
    setError(accepted.length === files.length ? "" : "仅支持 JPEG、PNG、WebP 和 GIF 图片。");
    if (databaseMode) {
      setPendingFiles((current) => [
        ...current,
        ...accepted.slice(0, remaining).map((file) => ({ file, url: URL.createObjectURL(file) })),
      ]);
      return;
    }
    const result = await uploadMediaFiles({
      files: accepted,
      ownerId: state.profile.id,
      purpose: "post",
      remainingSlots: remaining,
    });
    setLocalMedia((current) => [...current, ...result.assets]);
    if (result.errors.length) setError(result.errors.join("；"));
  }

  function validate() {
    if (!form) return "内容还没有加载完成。";
    if (type === "treehole" && !form.body.trim()) return "树洞内容不能为空。";
    if (["market", "lost"].includes(type) && !form.title.trim()) return "请填写标题。";
    if (type !== "treehole" && !form.title.trim() && !form.body.trim()) return "标题和正文至少填写一项。";
    if (["market", "errand", "skills", "buddy", "lost"].includes(type) && !form.body.trim()) return "请补充内容说明。";
    const data = form.featureData;
    if (type === "market" && (!stringValue(data.price).trim() || !stringValue(data.location).trim())) return "请补充价格和面交区域。";
    if (type === "errand" && (!form.campusPlaceId || !stringValue(data.helpType).trim() || !stringValue(data.urgency).trim())) return "请补充互助类别、交接地点和响应时间。";
    if (type === "skills" && (!stringValue(data.serviceMode).trim() || !stringValue(data.availableTime).trim())) return "请补充服务方式和可约时间。";
    if (type === "buddy" && (!stringValue(data.startsAt).trim() || !form.campusPlaceId)) return "请补充活动时间和集合地点。";
    if (type === "buddy" && (numberValue(data.targetPeople, 0) < 2 || numberValue(data.targetPeople, 0) > 12)) return "搭子总人数需为 2–12 人。";
    if (type === "lost" && (!stringValue(data.location).trim() || !stringValue(data.happenedAt).trim())) return "请补充地点和时间。";
    return "";
  }

  async function save() {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!form || !policy.canEdit || busy) return;
    setBusy(true);
    setError("");
    try {
      const tags = splitTags(form.tags);
      if (databaseMode) {
        const uploaded = [];
        for (const pending of pendingFiles) uploaded.push(await uploadServerImage(await compressImageForUpload(pending.file), "post"));
        const featureData = {
          ...form.featureData,
          ...(type === "buddy"
            ? {
                startsAt: shanghaiLocalInputToIso(stringValue(form.featureData.startsAt)) ?? "",
                endsAt: stringValue(form.featureData.endsAt)
                  ? shanghaiLocalInputToIso(stringValue(form.featureData.endsAt)) ?? ""
                  : "",
              }
            : {}),
        };
        await apiRequest(`/api/posts/${contentId}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: form.title.trim() || form.body.trim().slice(0, 28),
            summary: form.body.trim().slice(0, 500),
            body: form.body.trim(),
            tags,
            campusPlaceId: type === "errand" || type === "buddy" ? form.campusPlaceId : undefined,
            featureData,
            mediaIds: [...serverMedia.map((item) => item.id), ...uploaded.map((item) => item.id)],
          }),
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["me", "posts"] }),
          queryClient.invalidateQueries({ queryKey: ["feed"] }),
          queryClient.invalidateQueries({ queryKey: ["profile"] }),
          queryClient.invalidateQueries({ queryKey: ["post", contentId] }),
          queryClient.invalidateQueries({ queryKey: ["search"] }),
          queryClient.invalidateQueries({ queryKey: ["campus-now"] }),
        ]);
      } else if (type === "daily" || type === "circle") {
        updatePost(contentId, {
          title: form.title.trim() || form.body.trim().slice(0, 28),
          excerpt: form.body.trim(),
          content: form.body.trim(),
          tags,
          mediaAssets: localMedia,
        });
      } else {
        const featureData = {
          ...form.featureData,
          ...(type === "errand" || type === "buddy"
            ? {
                campusPlaceId: form.campusPlaceId ?? "",
                location: form.campusPlaceLabel,
              }
            : {}),
          ...(type === "buddy"
            ? {
                startsAt: shanghaiLocalInputToIso(stringValue(form.featureData.startsAt)) ?? stringValue(form.featureData.startsAt),
                endsAt: stringValue(form.featureData.endsAt)
                  ? shanghaiLocalInputToIso(stringValue(form.featureData.endsAt)) ?? stringValue(form.featureData.endsAt)
                  : "",
              }
            : {}),
        };
        updateFunctionPost(contentId, {
          title: form.title.trim() || form.body.trim().slice(0, 28),
          excerpt: form.body.trim(),
          tags,
          functionData: featureData,
          mediaAssets: localMedia,
        });
      }
      setNotice("修改已保存，相关页面会同步更新。 ");
      setInitialSnapshot(currentSnapshot);
      window.setTimeout(() => router.push(fromHref), 350);
    } catch (caught) {
      setError(caught instanceof ApiClientError || caught instanceof Error ? caught.message : "保存失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  if ((databaseMode && postQuery.isLoading) || (!databaseMode && !rawItem && !form)) {
    return <div className="flex min-h-dvh items-center justify-center"><LoaderCircle className="size-7 animate-spin text-primary" /></div>;
  }
  if (!rawItem || (databaseMode && postQuery.data && !postQuery.data.viewer.owner)) {
    return (
      <MobileShell mainClassName="pb-28">
        <section className="mt-24 rounded-[20px] border border-border bg-card p-7 text-center">
          <p className="font-bold">无法编辑这条内容</p>
          <p className="mt-2 text-sm text-muted-foreground">内容不存在，或当前账号没有编辑权限。</p>
          <Button asChild className="mt-4 rounded-[12px]"><Link href="/creator-center">返回内容管理</Link></Button>
        </section>
      </MobileShell>
    );
  }
  if (!form) return null;

  const mediaCount = databaseMode ? serverMedia.length + pendingFiles.length : localMedia.length;
  return (
    <MobileShell mainClassName="pb-0">
      <header className="frosted-nav sticky top-0 z-30 -mx-4 flex min-h-[68px] items-center gap-2 border-x-0 border-t-0 px-4 sm:-mx-5 sm:px-5">
        <Button type="button" variant="ghost" size="icon" className="rounded-full" aria-label="返回内容管理" onClick={requestLeave}>
          <ArrowLeft className="size-5" />
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] font-black">编辑内容</h1>
          <p className="truncate text-[11px] text-muted-foreground">{MANAGED_CONTENT_TYPE_LABELS[type]} · {sourceName}</p>
        </div>
        <span className="rounded-[9px] bg-secondary px-2 py-1 text-[11px] font-semibold text-muted-foreground">{rawStatus === "active" ? "展示中" : rawStatus}</span>
      </header>

      <section className="mt-4 rounded-[20px] bg-primary/8 px-4 py-3.5">
        <div className="flex items-start gap-3">
          <MapPin className="mt-0.5 size-4.5 shrink-0 text-primary" />
          <div className="min-w-0">
            <p className="text-sm font-bold">发布到 · {sourceName}</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">内容类型和发布位置不能在二次编辑时更换，避免评论与协作关系错位。</p>
          </div>
        </div>
      </section>

      {!policy.canEdit ? (
        <p className="mt-4 rounded-[16px] bg-amber-500/10 px-4 py-3 text-sm leading-6 text-amber-800 dark:text-amber-200">{policy.reason}</p>
      ) : null}
      {notice ? <p role="status" className="mt-4 rounded-[16px] bg-primary/10 px-4 py-3 text-sm font-semibold text-primary">{notice}</p> : null}
      {error ? <p role="alert" className="mt-4 rounded-[16px] bg-destructive/10 px-4 py-3 text-sm leading-6 text-destructive">{error}</p> : null}

      <EditorSection title="内容" description="先把同学最需要看到的信息写清楚，结构化信息放在后面。">
        {type !== "treehole" ? (
          <EditorField label={type === "market" || type === "lost" ? "标题" : "标题（可选）"} hint="最多 100 字">
            <Input value={form.title} maxLength={100} className="h-12 rounded-[15px] text-[15px] font-semibold" placeholder="一句话说明这条内容" disabled={!policy.canEdit} onChange={(event) => setForm((current) => current ? { ...current, title: event.target.value } : current)} />
          </EditorField>
        ) : null}
        <EditorField label={type === "treehole" ? "想说的话" : "正文"} hint="把关键信息写完整">
          <Textarea
            value={form.body}
            maxLength={20_000}
            className={cn("min-h-40 resize-none rounded-[16px] text-[15px] leading-7", fieldLock(policy, "body") && "cursor-not-allowed bg-secondary/55")}
            placeholder="补充时间、地点、状态或你希望同学怎样回应"
            disabled={!policy.canEdit || Boolean(fieldLock(policy, "body"))}
            onChange={(event) => setForm((current) => current ? { ...current, body: event.target.value } : current)}
          />
          <LockedHint reason={fieldLock(policy, "body")} />
        </EditorField>
      </EditorSection>

      <EditorSection title="图片" description="保留真实图片；没有图片时内容会以自然文本卡展示。">
        {mediaCount ? (
          <div className="grid grid-cols-3 gap-2">
            {databaseMode ? (
              <>
                {serverMedia.map((media) => (
                  <div key={media.id} className="relative aspect-square overflow-hidden rounded-[14px] bg-secondary">
                    {media.publicUrl ? <img src={media.publicUrl} alt="已发布图片" className="size-full object-cover" /> : null}
                    {policy.canEdit ? <button type="button" aria-label="移除图片" className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-black/55 text-white" onClick={() => setServerMedia((current) => current.filter((item) => item.id !== media.id))}><Trash2 className="size-4" /></button> : null}
                  </div>
                ))}
                {pendingFiles.map((pending) => (
                  <div key={pending.url} className="relative aspect-square overflow-hidden rounded-[14px] bg-secondary">
                    <img src={pending.url} alt="待上传图片" className="size-full object-cover" />
                    <button type="button" aria-label="移除图片" className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-black/55 text-white" onClick={() => { URL.revokeObjectURL(pending.url); setPendingFiles((current) => current.filter((item) => item.url !== pending.url)); }}><Trash2 className="size-4" /></button>
                  </div>
                ))}
              </>
            ) : localMedia.map((media) => (
              <div key={media.id} className="relative aspect-square overflow-hidden rounded-[14px] bg-secondary">
                <MediaImage assetId={media.id} alt={media.alt} className="size-full" />
                {policy.canEdit ? <button type="button" aria-label="移除图片" className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-black/55 text-white" onClick={() => setLocalMedia((current) => current.filter((item) => item.id !== media.id))}><Trash2 className="size-4" /></button> : null}
              </div>
            ))}
          </div>
        ) : null}
        <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="sr-only" onChange={(event) => { void addMedia(event.target.files); event.currentTarget.value = ""; }} />
        {policy.canEdit && mediaCount < 9 ? (
          <Button type="button" variant="outline" className="min-h-12 justify-start rounded-[15px] border-dashed" onClick={() => fileInputRef.current?.click()}>
            <ImagePlus className="size-5 text-primary" />
            添加图片
            <span className="ml-auto text-xs font-normal text-muted-foreground">{mediaCount}/9</span>
          </Button>
        ) : null}
      </EditorSection>

      {!["daily", "circle"].includes(type) ? (
        <EditorSection title="关键信息" description="这些字段会影响列表摘要和协作流程；有人参与后会自动锁定。">
          <FeatureFields
            type={type}
            form={form}
            policy={policy}
            onChange={changeFeature}
            campusPlaceId={form.campusPlaceId}
            campusPlaceLabel={form.campusPlaceLabel}
            hasWorkflow={databaseMode ? serverTaskCount > 0 : mockTaskCount > 0 || buddyParticipants > 0}
            onPlaceChange={(place) => setForm((current) => current
              ? {
                  ...current,
                  campusPlaceId: place?.id ?? null,
                  campusPlaceLabel: place?.canonicalName ?? "",
                }
              : current)}
          />
        </EditorSection>
      ) : null}

      <details className="mt-6 rounded-[20px] border border-border/60 bg-card p-4 shadow-[0_8px_28px_rgba(15,23,42,0.04)]">
        <summary className="cursor-pointer list-none text-[15px] font-black">补充信息</summary>
        <div className="mt-4">
          <EditorField label="标签" hint="用空格分隔，最多 10 个">
            <Input value={form.tags} className="h-12 rounded-[15px]" placeholder="例如 教材 自提 九成新" disabled={!policy.canEdit} onChange={(event) => setForm((current) => current ? { ...current, tags: event.target.value } : current)} />
          </EditorField>
        </div>
      </details>

      <EditorStickyActions>
        <div className="grid gap-2">
          <p
            className={cn(
              "text-xs font-semibold leading-5 text-muted-foreground",
              error && "text-destructive",
              dirty && !error && "text-primary",
              notice && !dirty && !error && "text-emerald-700 dark:text-emerald-300",
            )}
            role={error ? "alert" : "status"}
            aria-live={error ? "assertive" : "polite"}
          >
            {busy
              ? "正在保存修改…"
              : error
                ? error
                : dirty
                  ? "有修改尚未保存"
                  : notice || "所有修改已保存"}
          </p>
          <div className="grid grid-cols-[.8fr_1.2fr] gap-2">
            <Button type="button" variant="outline" className="h-12 rounded-[14px]" onClick={requestLeave}>取消</Button>
            <Button type="button" className="h-12 rounded-[14px]" disabled={!policy.canEdit || busy || !dirty} onClick={() => void save()}>
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
              {busy ? "保存中" : dirty ? "保存修改" : "已保存"}
            </Button>
          </div>
        </div>
      </EditorStickyActions>

      <MockDialog
        open={leaveOpen}
        title="放弃未保存的修改？"
        description="返回后本次修改不会保存，已经发布的内容保持不变。"
        variant="confirm"
        onClose={() => setLeaveOpen(false)}
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setLeaveOpen(false)}>继续编辑</Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                if (!databaseMode) {
                  const initialIds = new Set((mockItem?.mediaAssetIds ?? []));
                  localMedia.filter((asset) => !initialIds.has(asset.id)).forEach((asset) => void deleteMediaBlob(asset.id).catch(() => undefined));
                }
                setLeaveOpen(false);
                router.push(fromHref);
              }}
            >
              放弃修改
            </Button>
          </>
        }
      />
    </MobileShell>
  );
}
