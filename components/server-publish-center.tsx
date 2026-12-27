"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ImagePlus,
  Eye,
  LoaderCircle,
  PlusCircle,
  Trash2,
} from "lucide-react";

import { MockSheet } from "@/components/mock-sheet";
import { PublishDestination } from "@/components/publish-destination";
import { usePlatformRuntime } from "@/components/platform-runtime-provider";
import { CirclePublishPicker } from "@/components/circle-publish-picker";
import { CampusRealLifePublishFields } from "@/components/campus-real-life-publish-fields";
import { MobileStickyAction } from "@/components/mobile-sticky-action";
import { PublishingOptionsPanel } from "@/components/publishing-options-panel";
import { PublishPreviewSheet } from "@/components/publish-preview-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { validateCircleCandidate } from "@/lib/circle-governance";
import {
  CONTENT_PUBLISH_TYPES,
  PUBLISH_DEFINITIONS,
  PUBLISH_GROUP_ORDER,
  publishDefinition,
  type PublishType,
} from "@/lib/publish-definitions";
import { compressImageForUpload, uploadServerImage } from "@/lib/server-media-client";
import { useMockStore } from "@/hooks/use-mock-store";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import {
  CAMPUS_HELP_CATEGORIES,
  BUDDY_CATEGORIES,
  helpDeadlineForUrgency,
  type CampusHelpUrgency,
} from "@/lib/campus-real-life";
import type { NetworkContactViewModel } from "@/lib/network";
import type { GrowthMutationFeedback } from "@/lib/growth-feedback";
import { PublishTip } from "@/components/publish-tip";
import { applyGrowthMutationFeedback } from "@/hooks/community/growth-feedback";
import {
  isFeaturePublic,
  isPublishTypeAvailable,
  isPublishTypePublic,
} from "@/lib/platform-features";
import {
  hasCustomPublishingOptions,
  isoToShanghaiLocalInput,
  publishingOptionsSummary,
  shanghaiLocalInputToIso,
  type CommentPermission,
  type ContentDisclosure,
} from "@/lib/publishing";

const allowed = [
  "daily",
  "circle",
  "market",
  "errand",
  "skills",
  "buddy",
  "lost",
  "treehole",
  "create-circle",
] as const satisfies readonly PublishType[];
type Type = PublishType;
type PublishCircle = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  official: boolean;
  avatarMediaId?: string | null;
  avatarUrl?: string | null;
  viewer: { joined: boolean; owner: boolean; role: string | null };
};
type ServerDraftResponse = {
  id: string;
  type: Exclude<PublishType, "create-circle">;
  actingAccountId: string | null;
  title: string;
  body: string;
  tags: string[];
  mediaIds: string[];
  media?: Array<{ id: string; publicUrl: string | null }>;
  coverMediaId: string | null;
  campusPlaceId: string | null;
  locationLabel: string;
  visibility: "public" | "followers" | "private";
  commentPermission: CommentPermission;
  contentDisclosure: ContentDisclosure;
  sourceNote: string;
  scheduledAt: string | null;
  coauthorAccountIds: string[];
  circleId?: string | null;
  organizationId?: string | null;
  featureData: Record<string, unknown>;
  updatedAt: string;
};
type PendingServerMedia = {
  key: string;
  file: File | null;
  url: string;
  mediaId: string | null;
  name: string;
};

function sanitizeFromHref(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return undefined;
  return value;
}

function initialFields(type: Type): Record<string, string> {
  if (type === "market") return { category: "教材", condition: "九成新" };
  if (type === "errand")
    return {
      helpType: CAMPUS_HELP_CATEGORIES[0],
      urgency: "今天",
      rewardMode: "free",
    };
  if (type === "buddy")
    return { buddyType: BUDDY_CATEGORIES[0], targetPeople: "2" };
  if (type === "lost") return { kind: "lost" };
  return {};
}

export function ServerPublishCenter() {
  const router = useRouter();
  const platformRuntime = usePlatformRuntime();
  const queryClient = useQueryClient();
  const bootstrap = useAppBootstrap();
  const featureRollouts = bootstrap.data?.features;
  const search = useSearchParams();
  const queryDraft = search.get("draft");
  const { state: localState, deleteDraft } = useMockStore();
  const requested = search.get("type") as Type | null;
  const [type, setType] = useState<Type>(
    requested && allowed.includes(requested) ? requested : "daily",
  );
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tags, setTags] = useState("");
  const [fields, setFields] = useState<Record<string, string>>(() => initialFields(type));
  const [files, setFilesState] = useState<PendingServerMedia[]>([]);
  const filesRef = useRef(files);
  const setFiles = useCallback((update: PendingServerMedia[] | ((current: PendingServerMedia[]) => PendingServerMedia[])) => {
    const next = typeof update === "function" ? update(filesRef.current) : update;
    filesRef.current = next;
    setFilesState(next);
  }, []);
  const mediaUploadsRef = useRef(new Map<string, Promise<PendingServerMedia>>());
  // Upload completion changes URLs/ids, while this key tracks only selections
  // and their order so normalization cannot schedule another autosave forever.
  const mediaSelectionKey = files.map(item => item.key).join(",");
  const [busy, setBusy] = useState(false);
  const [error, setErrorState] = useState("");
  const errorRef = useRef("");
  const errorVersionRef = useRef(0);
  const setError = useCallback((value: string) => {
    errorVersionRef.current++;
    errorRef.current = value;
    setErrorState(value);
  }, []);
  const [createdHref, setCreatedHref] = useState("");
  const [circleId, setCircleId] = useState("");
  const [visibility, setVisibility] = useState<"public" | "followers" | "private">("public");
  const [commentPermission, setCommentPermission] =
    useState<CommentPermission>("everyone");
  const [contentDisclosure, setContentDisclosure] =
    useState<ContentDisclosure>("original");
  const [sourceNote, setSourceNote] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [campusPlaceId, setCampusPlaceId] = useState<string | null>(null);
  const [campusPlaceLabel, setCampusPlaceLabel] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [coauthorAccountIds, setCoauthorAccountIds] = useState<string[]>([]);
  const [typeSheetOpen, setTypeSheetOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [loadedDraftId, setLoadedDraftId] = useState<string | null>(null);
  const loadedDraftIdRef = useRef<string | null>(null);
  const draftClientIdRef = useRef<string | null>(null);
  const draftSaveQueueRef = useRef<Promise<string | undefined>>(Promise.resolve(undefined));
  const [draftCircleSlug, setDraftCircleSlug] = useState("");
  const [draftNotice, setDraftNotice] = useState("");
  const [growthNotice, setGrowthNotice] = useState("");
  const [circleNavigationBusy, setCircleNavigationBusy] = useState(false);
  const publicPublishTypes = useMemo(
    () =>
      CONTENT_PUBLISH_TYPES.filter((item) =>
        isPublishTypePublic(featureRollouts, item),
      ),
    [featureRollouts],
  );
  const circleCreationPublic = isPublishTypePublic(
    featureRollouts,
    "create-circle",
  );
  const aiDisclosurePublic = isFeaturePublic(
    featureRollouts,
    "aiDisclosureUi",
  );
  const circleSlug = search.get("circle") ?? "";
  const fromHref = sanitizeFromHref(search.get("from"));
  const flowSource = search.get("from");
  const returnDraftId = search.get("returnDraft");

  useEffect(() => {
    if (!bootstrap.data || isPublishTypeAvailable(featureRollouts, type)) return;
    setType("daily");
    setFields(initialFields("daily"));
    setError("该发布能力当前已暂停，已为你切换到发布日常。");
  }, [bootstrap.data, featureRollouts, type]);

  useEffect(() => {
    if (
      aiDisclosurePublic ||
      (contentDisclosure !== "ai_assisted" &&
        contentDisclosure !== "ai_generated")
    )
      return;
    setContentDisclosure("original");
  }, [aiDisclosurePublic, contentDisclosure]);
  const circles = useQuery({
    queryKey: ["circles", "publish"],
    queryFn: () => apiRequest<PublishCircle[]>("/api/circles"),
    enabled: type === "circle" || type === "create-circle",
  });
  const circleEligibility = useQuery({
    queryKey: ["circles", "eligibility"],
    queryFn: () =>
      apiRequest<{
        canCreate: boolean;
        featureEnabled: boolean;
        reason: string;
        ownedCount: number;
        maxOwned: number;
        requiredBadges: { key: string; name: string; earned: boolean }[];
      }>("/api/circles/eligibility"),
    enabled: type === "create-circle",
    staleTime: 60_000,
  });
  const contacts = useQuery({
    queryKey: ["network", "contacts"],
    queryFn: () => apiRequest<NetworkContactViewModel[]>("/api/network/contacts"),
    enabled: type !== "create-circle",
  });
  const serverDrafts = useQuery({
    queryKey: ["me", "drafts"],
    queryFn: () => apiRequest<ServerDraftResponse[]>("/api/me/drafts"),
  });
  const publishTargets = useMemo(() => (circles.data ?? [])
    .filter((circle) => !circle.official && (circle.viewer.joined || circle.viewer.owner))
    .map((circle) => ({
      id: circle.id,
      slug: circle.slug,
      name: circle.name,
      description: circle.description,
      role: circle.viewer.owner ? "圈主" as const : circle.viewer.role === "admin" ? "管理员" as const : "成员" as const,
      owned: circle.viewer.owner,
      avatarMediaId: circle.avatarMediaId ?? null,
      avatarUrl: circle.avatarUrl ?? null,
    })), [circles.data]);
  const selectedCircle = publishTargets.find((circle) => circle.id === circleId);
  const blockedCircle = circleSlug && !publishTargets.some((circle) => circle.slug === circleSlug)
    ? circles.data?.find((circle) => circle.slug === circleSlug && !circle.official)
    : undefined;
  const missingFields = useMemo(() => {
    const hasContent = Boolean(title.trim() || body.trim());
    if (type === "create-circle")
      return [title.trim().length < 2 && "圈子名称", !body.trim() && "圈子介绍"].filter(Boolean) as string[];
    if (type === "treehole") return body.trim() ? [] : ["树洞内容"];
    if (type === "circle") return [!circleId && "圈子", !hasContent && "标题或正文"].filter(Boolean) as string[];
    if (type === "market") return [!title.trim() && "商品名称", !body.trim() && "商品描述", !fields.price?.trim() && "价格", !fields.category?.trim() && "分类", !fields.condition?.trim() && "成色", !fields.location?.trim() && "面交区域"].filter(Boolean) as string[];
    if (type === "errand")
      return [
        !hasContent && "需求说明",
        !fields.helpType?.trim() && "互助类别",
        !campusPlaceId && "交接地点",
        !fields.urgency?.trim() && "响应时间",
      ].filter(Boolean) as string[];
    if (type === "skills") return [!hasContent && "服务标题或说明", !fields.serviceMode?.trim() && "服务方式", !fields.availableTime?.trim() && "可约时间"].filter(Boolean) as string[];
    if (type === "buddy")
      return [
        !hasContent && "活动标题或说明",
        !fields.buddyType?.trim() && "活动类型",
        !fields.startsAt?.trim() && "开始时间",
        !campusPlaceId && "集合地点",
        !fields.targetPeople?.trim() && "人数",
      ].filter(Boolean) as string[];
    if (type === "lost") return [!title.trim() && "物品名称", !body.trim() && "物品特征", !fields.location?.trim() && "地点", !fields.happenedAt?.trim() && "时间"].filter(Boolean) as string[];
    return hasContent ? [] : ["标题或正文"];
  }, [body, campusPlaceId, circleId, fields, title, type]);
  const circleValidation = useMemo(
    () =>
      type === "create-circle" && title.trim().length >= 2
        ? validateCircleCandidate(
            { name: title, category: fields.category, description: body },
            (circles.data ?? []).map((circle) => ({
              name: circle.name,
              slug: circle.slug,
              category: circle.category,
            })),
          )
        : null,
    [body, circles.data, fields.category, title, type],
  );
  const scheduleIso = scheduledAt ? shanghaiLocalInputToIso(scheduledAt) : null;
  const publishingMissingFields =
    type === "create-circle"
      ? []
      : [
          contentDisclosure === "repost" && !sourceNote.trim() && "转载来源",
          scheduledAt && !scheduleIso && "有效的定时发布时间",
        ].filter(Boolean) as string[];
  const publishingMetadataValid = publishingMissingFields.length === 0;
  const submissionMissingFields = [...missingFields, ...publishingMissingFields];
  const canSubmit =
    missingFields.length === 0 &&
    circleValidation?.allowed !== false &&
    publishingMetadataValid &&
    (type !== "create-circle" || circleEligibility.data?.canCreate === true);
  const definition = publishDefinition(type);
  const publishingLocationLabel =
    type === "errand" || type === "buddy"
      ? [campusPlaceLabel, fields.locationNote].filter(Boolean).join(" · ")
      : locationLabel;
  const settingsSummary = publishingOptionsSummary({
    visibility,
    commentPermission,
    contentDisclosure,
    scheduledAt,
    locationLabel: publishingLocationLabel,
    coauthorCount: coauthorAccountIds.length,
  });

  useEffect(() => {
    if (!publishingMetadataValid && !detailsOpen) setDetailsOpen(true);
  }, [detailsOpen, publishingMetadataValid]);

  function updateLoadedDraftId(id: string | null) {
    loadedDraftIdRef.current = id;
    setLoadedDraftId(id);
  }

  function selectType(nextType: Type) {
    setType(nextType);
    setFields(initialFields(nextType));
    setCircleId("");
    setCampusPlaceId(null);
    setCampusPlaceLabel("");
    setDraftCircleSlug("");
    setError("");
    setDetailsOpen(false);
    setTypeSheetOpen(false);
  }

  useEffect(() => {
    if (!queryDraft || loadedDraftId === queryDraft) return;
    const serverDraft = serverDrafts.data?.find((item) => item.id === queryDraft);
    if (serverDraft) {
      setType(serverDraft.type);
      setTitle(serverDraft.title);
      setBody(serverDraft.body);
      setTags(serverDraft.tags.join(" "));
      setFields({
        ...initialFields(serverDraft.type),
        ...Object.fromEntries(
          Object.entries(serverDraft.featureData ?? {}).flatMap(([key, value]) =>
            typeof value === "string" ? [[key, value]] : [],
          ),
        ),
      });
      setCircleId(serverDraft.circleId ?? "");
      setVisibility(serverDraft.visibility);
      setCommentPermission(serverDraft.commentPermission);
      setContentDisclosure(serverDraft.contentDisclosure);
      setSourceNote(serverDraft.sourceNote);
      setLocationLabel(serverDraft.locationLabel);
      setCampusPlaceId(serverDraft.campusPlaceId ?? null);
      setCampusPlaceLabel(serverDraft.locationLabel.split(" · ")[0] ?? "");
      setScheduledAt(isoToShanghaiLocalInput(serverDraft.scheduledAt));
      setCoauthorAccountIds(serverDraft.coauthorAccountIds);
      setFiles(
        (serverDraft.media ?? []).map((item) => ({
          key: item.id,
          file: null,
          url: item.publicUrl ?? "",
          mediaId: item.id,
          name: "草稿图片",
        })),
      );
      setError("");
      setDetailsOpen(
        serverDraft.tags.length > 0 ||
          hasCustomPublishingOptions({
            visibility: serverDraft.visibility,
            commentPermission: serverDraft.commentPermission,
            contentDisclosure: serverDraft.contentDisclosure,
            sourceNote: serverDraft.sourceNote,
            locationLabel: serverDraft.locationLabel,
            scheduledAt: serverDraft.scheduledAt ?? "",
            coauthorCount: serverDraft.coauthorAccountIds.length,
          }),
      );
      updateLoadedDraftId(serverDraft.id);
      setDraftNotice("已恢复草稿，可以继续编辑。");
      return undefined;
    }
    const draft = localState.drafts.find((item) => item.id === queryDraft);
    if (!draft) return;

    const payload = draft.payload as Partial<{
      title: string;
      body: string;
      tags: string;
      fields: Record<string, string>;
      visibility: "public" | "followers" | "private";
      commentPermission: CommentPermission;
      contentDisclosure: ContentDisclosure;
      sourceNote: string;
      locationLabel: string;
      scheduledAt: string;
      coauthorAccountIds: string[];
      form: Record<string, unknown>;
      tagDraft: string;
    }>;
    const legacyForm = payload.form ?? {};
    const readLegacy = (key: string) =>
      typeof legacyForm[key] === "string" ? legacyForm[key] : "";
    const legacyFields: Record<string, string> = {};
    for (const [source, target] of [
      ["price", "price"],
      ["originalPrice", "originalPrice"],
      ["category", "category"],
      ["condition", "condition"],
      ["location", "location"],
      ["start", "start"],
      ["end", "end"],
      ["deadline", "deadline"],
      ["serviceMode", "serviceMode"],
      ["availableTime", "availableTime"],
      ["time", "time"],
      ["people", "targetPeople"],
      ["targetPeople", "targetPeople"],
      ["lostTime", "happenedAt"],
      ["happenedAt", "happenedAt"],
      ["kind", "kind"],
      ["urgency", "urgency"],
    ] as const) {
      const value = readLegacy(source);
      if (value) legacyFields[target] = value;
    }

    setType(draft.type);
    setTitle(
      payload.title ||
        readLegacy("title") ||
        readLegacy("name") ||
        draft.title,
    );
    setBody(payload.body || readLegacy("body") || draft.summary);
    setTags(payload.tags || payload.tagDraft || "");
    setFields({
      ...initialFields(draft.type),
      ...legacyFields,
      ...(payload.fields ?? {}),
    });
    setVisibility(payload.visibility || "public");
    setCommentPermission(payload.commentPermission || "everyone");
    setContentDisclosure(payload.contentDisclosure || "original");
    setSourceNote(payload.sourceNote || "");
    setLocationLabel(payload.locationLabel || "");
    setCampusPlaceId(null);
    setCampusPlaceLabel(payload.locationLabel || "");
    setScheduledAt(payload.scheduledAt || "");
    setCoauthorAccountIds(payload.coauthorAccountIds || []);
    setDraftCircleSlug(
      draft.circleSlug || readLegacy("circleSlug") || "",
    );
    setFiles([]);
    setError("");
    setDetailsOpen(
      Boolean(payload.tags || payload.tagDraft) ||
        hasCustomPublishingOptions({
          visibility: payload.visibility || "public",
          commentPermission: payload.commentPermission || "everyone",
          contentDisclosure: payload.contentDisclosure || "original",
          sourceNote: payload.sourceNote,
          locationLabel: payload.locationLabel,
          scheduledAt: payload.scheduledAt,
          coauthorCount: payload.coauthorAccountIds?.length,
        }),
    );
    updateLoadedDraftId(draft.id);
    setDraftNotice("已载入本地草稿，可以继续编辑。");
  }, [loadedDraftId, localState.drafts, queryDraft, serverDrafts.data]);

  useEffect(() => {
    if (type !== "circle" || circleId) return;
    const targetSlug = draftCircleSlug || circleSlug;
    const requestedCircle = publishTargets.find(
      (item) => item.slug === targetSlug,
    );
    if (requestedCircle) {
      setCircleId(requestedCircle.id);
      return;
    }
    if (!targetSlug && publishTargets[0]) setCircleId(publishTargets[0].id);
  }, [circleId, circleSlug, draftCircleSlug, publishTargets, type]);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const accepted = Array.from(list).filter((file) =>
      ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(
        file.type,
      ),
    );
    if (accepted.length !== list.length)
      setError("仅支持 JPEG、PNG、WebP 和 GIF。");
    setFiles((current) =>
      [
        ...current,
        ...accepted.map((file) => ({
          key: crypto.randomUUID(),
          file,
          url: URL.createObjectURL(file),
          mediaId: null,
          name: file.name,
        })),
      ].slice(0, 9),
    );
  }

  function move(index: number, direction: -1 | 1) {
    setFiles((current) => {
      const next = [...current];
      const target = index + direction;
      if (!next[target]) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function setCover(index: number) {
    setFiles((current) => {
      if (index <= 0 || !current[index]) return current;
      const next = [...current];
      const [cover] = next.splice(index, 1);
      next.unshift(cover);
      return next;
    });
  }

  async function ensureDraftMediaUploaded() {
    while (true) {
      const item = filesRef.current.find(candidate => !candidate.mediaId && candidate.file);
      if (!item) return filesRef.current.filter(candidate => candidate.mediaId);
      let pending = mediaUploadsRef.current.get(item.key);
      if (!pending) {
        pending = compressImageForUpload(item.file!)
          .then(prepared => uploadServerImage(prepared, "post"))
          .then(media => ({
          ...item,
          file: null,
          mediaId: media.id,
          url: media.publicUrl ?? item.url,
        }));
        mediaUploadsRef.current.set(item.key, pending);
      }
      try {
        const uploaded = await pending;
        // Merge into the live selection: a removed item stays removed, and a
        // new selection or changed cover keeps its current position.
        setFiles(current => current.map(candidate =>
          candidate.key === item.key && !candidate.mediaId ? uploaded : candidate,
        ));
      } finally {
        if (mediaUploadsRef.current.get(item.key) === pending) mediaUploadsRef.current.delete(item.key);
      }
    }
  }

  async function persistCurrentDraft(automatic: boolean, errorVersion: number) {
    if (type === "create-circle") {
      setError("创建圈子暂不支持草稿，请补齐信息后直接提交。");
      return;
    }
    try {
      const scheduledIso = scheduledAt
        ? shanghaiLocalInputToIso(scheduledAt)
        : null;
      if (scheduledAt && !scheduledIso) {
        setDetailsOpen(true);
        setError("定时发布时间格式无效。");
        return undefined;
      }
      const uploadedMedia = await ensureDraftMediaUploaded();
      const mediaIds = uploadedMedia
        .map((item) => item.mediaId)
        .filter((id): id is string => Boolean(id));
      draftClientIdRef.current ??= crypto.randomUUID();
      const values = {
        clientDraftId: draftClientIdRef.current,
        type,
        actingAccountId: null,
        organizationId: null,
        circleId: type === "circle" ? circleId || null : null,
        title,
        body,
        tags: tags.split(/[,，#\s]+/).filter(Boolean).slice(0, 10),
        mediaIds,
        coverMediaId: mediaIds[0] ?? null,
        campusPlaceId,
        locationLabel:
          type === "errand" || type === "buddy"
            ? [campusPlaceLabel, fields.locationNote].filter(Boolean).join(" · ")
            : locationLabel,
        visibility,
        commentPermission,
        contentDisclosure,
        sourceNote,
        scheduledAt: scheduledIso,
        coauthorAccountIds,
        featureData: fields,
      };
      const activeDraftId = loadedDraftIdRef.current;
      const existingServerDraft = Boolean(
        activeDraftId &&
          (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            activeDraftId,
          ) || serverDrafts.data?.some((item) => item.id === activeDraftId)),
      );
      const saved = await apiRequest<ServerDraftResponse>(
        existingServerDraft ? `/api/me/drafts/${activeDraftId}` : "/api/me/drafts",
        {
          method: existingServerDraft ? "PATCH" : "POST",
          body: JSON.stringify(values),
        },
      );
      if (activeDraftId && !existingServerDraft) deleteDraft(activeDraftId);
      updateLoadedDraftId(saved.id);
      if (errorVersionRef.current === errorVersion && (!automatic || !errorRef.current)) {
        if (!automatic) setError("");
        setDraftNotice("草稿已自动保存，可在内容管理中继续编辑。");
      }
      await serverDrafts.refetch();
      return saved.id;
    } catch (caught) {
      if (errorVersionRef.current === errorVersion && (!automatic || !errorRef.current)) {
        setError(caught instanceof Error ? caught.message : "草稿保存失败，请重试。");
      }
      return undefined;
    }
  }

  const persistDraftRef = useRef(persistCurrentDraft);
  persistDraftRef.current = persistCurrentDraft;

  function saveCurrentDraft(automatic = false) {
    // A newer explicit save owns feedback before it starts running. Older ACKs
    // must not clear an error or invalidate that queued save's failure message.
    const errorVersion = automatic ? errorVersionRef.current : ++errorVersionRef.current;
    const queuedSave = draftSaveQueueRef.current.then(
      () => persistDraftRef.current(automatic, errorVersion),
      () => persistDraftRef.current(automatic, errorVersion),
    );
    draftSaveQueueRef.current = queuedSave;
    return queuedSave;
  }

  async function navigateBetweenPublishAndCircle() {
    if (circleNavigationBusy) return;
    setCircleNavigationBusy(true);
    try {
      if (type === "create-circle") {
        router.push(
          flowSource === "circles"
            ? "/circles?tab=mine"
            : returnDraftId
              ? `/post/new?draft=${encodeURIComponent(returnDraftId)}`
              : "/post/new?type=daily",
        );
        return;
      }
      const shouldSave = Boolean(title.trim() || body.trim() || files.length);
      const draftId = shouldSave
        ? await saveCurrentDraft()
        : loadedDraftIdRef.current;
      router.push(
        `/post/new?type=create-circle&from=publish${draftId ? `&returnDraft=${encodeURIComponent(draftId)}` : ""}`,
      );
    } finally {
      setCircleNavigationBusy(false);
    }
  }

  useEffect(() => {
    if (busy || createdHref || type === "create-circle" || (!title.trim() && !body.trim())) return;
    const timer = window.setTimeout(() => {
      void saveCurrentDraft(true);
    }, 4_000);
    return () => window.clearTimeout(timer);
    // The explicit field list keeps autosave tied to user-authored draft data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    body,
    busy,
    circleId,
    coauthorAccountIds,
    commentPermission,
    contentDisclosure,
    createdHref,
    fields,
    campusPlaceId,
    campusPlaceLabel,
    locationLabel,
    mediaSelectionKey,
    scheduledAt,
    sourceNote,
    tags,
    title,
    type,
    visibility,
  ]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (platformRuntime.readOnly) {
      setError(platformRuntime.writeDisabledReason);
      return;
    }
    if (type === "create-circle" && !circleEligibility.data?.canCreate) {
      setError(
        circleEligibility.isError
          ? "建圈资格确认失败，请重新检查后再提交。"
          : circleEligibility.data?.reason || "正在确认建圈资格，请稍候。",
      );
      return;
    }
    if (!canSubmit || (type === "circle" && !circleId)) {
      if (!publishingMetadataValid) setDetailsOpen(true);
      setError(`请先补充：${submissionMissingFields.join("、")}。`);
      return;
    }
    const buddyStartsAt = type === "buddy"
      ? shanghaiLocalInputToIso(fields.startsAt || "")
      : null;
    const buddyEndsAt = type === "buddy" && fields.endsAt
      ? shanghaiLocalInputToIso(fields.endsAt)
      : null;
    if (type === "buddy") {
      const targetPeople = Number(fields.targetPeople);
      if (!buddyStartsAt) {
        setError("请选择有效的搭子开始时间。");
        return;
      }
      if (buddyEndsAt && new Date(buddyEndsAt).getTime() <= new Date(buddyStartsAt).getTime()) {
        setError("结束时间必须晚于开始时间。");
        return;
      }
      if (!Number.isInteger(targetPeople) || targetPeople < 2 || targetPeople > 12) {
        setError("搭子总人数需要填写 2 到 12 的整数。");
        return;
      }
    }
    setBusy(true);
    setError("");
    try {
      if (type === "create-circle") {
        const rawSlug = fields.slug?.trim().toLowerCase();
        const slug =
          rawSlug && /^[a-z0-9-]{3,40}$/.test(rawSlug)
            ? rawSlug
            : `circle-${Date.now().toString(36)}`;
        const circle = await apiRequest<{ slug: string }>("/api/circles", {
          method: "POST",
          body: JSON.stringify({
            name: title,
            slug,
            description: body,
            category: fields.category || "生活",
          }),
        });
        setCreatedHref(`/circles/${circle.slug}`);
        void Promise.all([
          queryClient.invalidateQueries({ queryKey: ["circles"] }),
          queryClient.invalidateQueries({ queryKey: ["community-feed"] }),
          queryClient.invalidateQueries({ queryKey: ["search"] }),
          queryClient.invalidateQueries({ queryKey: ["me", "management"] }),
          queryClient.invalidateQueries({ queryKey: ["conversations"] }),
        ]);
        return;
      }
      const uploadedMedia = await ensureDraftMediaUploaded();
      const mediaIds = uploadedMedia
        .map((item) => item.mediaId)
        .filter((id): id is string => Boolean(id));
      const helpDeadline = type === "errand"
        ? helpDeadlineForUrgency(
            (fields.urgency || "今天") as CampusHelpUrgency,
            new Date(),
          ).toISOString()
        : null;
      const post = await apiRequest<{
        id: string;
        growthFeedback?: GrowthMutationFeedback;
      }>("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          type,
          title: title || body.slice(0, 28),
          summary: body.slice(0, 500),
          body,
          tags: tags
            .split(/[，,、#\s]+/)
            .filter(Boolean)
            .slice(0, 10),
          circleId: type === "circle" ? circleId || null : null,
          actingAccountId: null,
          organizationId: null,
          mediaIds,
          coverMediaId: mediaIds[0] ?? null,
          campusPlaceId,
          visibility,
          commentPermission,
          contentDisclosure,
          sourceNote,
          locationLabel:
            type === "errand" || type === "buddy"
              ? [campusPlaceLabel, fields.locationNote].filter(Boolean).join(" · ")
              : locationLabel,
          scheduledAt: scheduleIso,
          coauthorAccountIds,
          featureData: {
            ...fields,
            ...(type === "errand"
              ? {
                  category: fields.helpType,
                  location: campusPlaceLabel,
                  campusPlaceId,
                  deadline: helpDeadline,
                  expiresAt: helpDeadline,
                }
              : {}),
            ...(type === "buddy"
              ? {
                  category: fields.buddyType,
                  location: campusPlaceLabel,
                  campusPlaceId,
                  startsAt: buddyStartsAt,
                  endsAt: buddyEndsAt ?? "",
                  time: fields.startsAt,
                }
              : {}),
            __hasExplicitTitle: Boolean(title.trim()),
            __presentation: uploadedMedia.length
              ? "media"
              : type === "daily" || type === "circle"
                ? "text"
                : "feature",
          },
          anonymous: type === "treehole",
        }),
      });
      setGrowthNotice(
        applyGrowthMutationFeedback(queryClient, post.growthFeedback),
      );
      setCreatedHref(`/posts/${post.id}`);
      await draftSaveQueueRef.current;
      const activeDraftId = loadedDraftIdRef.current;
      if (activeDraftId) {
        if (
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            activeDraftId,
          ) || serverDrafts.data?.some((item) => item.id === activeDraftId)
        )
          await apiRequest(`/api/me/drafts/${activeDraftId}`, { method: "DELETE" });
        else deleteDraft(activeDraftId);
        updateLoadedDraftId(null);
        draftClientIdRef.current = null;
      }
    } catch (caught) {
      setError(
        caught instanceof ApiClientError || caught instanceof Error
          ? caught.message
          : "发布失败，请重试。",
      );
    } finally {
      setBusy(false);
    }
  }

  if (createdHref)
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-[520px] items-center px-4">
        <section className="theme-card w-full rounded-[24px] p-6 text-center">
          <CheckCircle2 className="mx-auto size-12 text-primary" />
          <h1 className="mt-4 text-xl font-semibold">{type === "create-circle" ? "圈子已创建" : "发布成功"}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {definition.success}
          </p>
          {growthNotice ? (
            <p className="mt-2 text-sm font-medium text-primary" role="status">
              {growthNotice}
            </p>
          ) : null}
          <div className="mt-5 grid gap-2">
            <Button asChild className="h-12 rounded-[14px]">
              <Link href={createdHref}>查看内容</Link>
            </Button>
            <Button asChild variant="outline" className="h-12 rounded-[14px]">
              <Link href={fromHref ?? definition.destinationHref}>返回{fromHref ? "来源页面" : definition.destinationName}</Link>
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button asChild variant="secondary" className="h-11 rounded-[14px]"><Link href="/creator-center">去管理</Link></Button>
              <Button type="button" variant="ghost" className="h-11 rounded-[14px]" onClick={() => { setCreatedHref(""); setGrowthNotice(""); setTitle(""); setBody(""); setTags(""); setFields(initialFields(type)); setFiles([]); setDetailsOpen(false); }}>继续发布</Button>
            </div>
          </div>
        </section>
      </div>
    );

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[520px] bg-background pb-28">
      <header className="sticky top-0 z-20 grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border/60 bg-background px-4">
        <Button asChild variant="ghost" className="press min-h-11 justify-self-start px-2">
          <Link
            href={fromHref ?? definition.destinationHref}
            aria-label="返回来源页面"
          >
            取消
          </Link>
        </Button>
        <h1 className="min-w-0">
          <button type="button" className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-secondary px-3.5 text-sm font-bold" onClick={() => setTypeSheetOpen(true)}>
            <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", type === "treehole" ? "bg-letter" : "bg-primary")} />
            {definition.label}<ChevronDown className="size-3.5 shrink-0" />
          </button>
        </h1>
        <Button
          type="submit"
          form="server-publish"
          disabled={
            platformRuntime.readOnly ||
            !canSubmit ||
            busy ||
            (type === "circle" && !circleId)
          }
          title={
            platformRuntime.readOnly
              ? platformRuntime.writeDisabledReason
              : type === "create-circle" && !circleEligibility.data?.canCreate
                ? circleEligibility.isError
                  ? "建圈资格确认失败，请重新检查"
                  : circleEligibility.data?.reason || "正在确认建圈资格"
                : undefined
          }
          className="press min-h-11 justify-self-end rounded-[14px] px-4"
        >
          {busy ? "发布中" : "发布"}
        </Button>
      </header>
      <form
        id="server-publish"
        className="grid gap-5 px-4 pt-5"
        onSubmit={(event) => void submit(event)}
      >
        <PublishDestination
          name={type === "circle" && selectedCircle ? selectedCircle.name : definition.destinationName}
          description={definition.purpose}
          typeControl={null}
          action={type === "create-circle" || circleCreationPublic ? <button
            type="button"
            disabled={circleNavigationBusy}
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] px-1 text-xs font-semibold text-primary"
            onClick={() => void navigateBetweenPublishAndCircle()}
          >
            <PlusCircle className="size-4" />
            {circleNavigationBusy
              ? "正在保存并打开…"
              : type === "create-circle"
                ? flowSource === "circles" ? "返回圈子" : "返回发布内容"
                : "申请创建长期圈子"}
          </button> : null}
        />
        {type === "circle" ? (
          <CirclePublishPicker
            targets={publishTargets}
            selectedId={selectedCircle?.id ?? ""}
            blockedCircleName={blockedCircle?.name}
            loading={circles.isLoading}
            onSelect={(target) => setCircleId(target.id)}
          />
        ) : null}
        <PublishTip type={type} />
        {type === "create-circle" ? (
          <section
            aria-label="建圈资格"
            aria-live="polite"
            className={cn(
              "rounded-[16px] border p-4 text-sm leading-6",
              circleEligibility.data?.canCreate
                ? "border-primary/20 bg-primary/[0.06]"
                : "border-amber-500/25 bg-amber-500/10 text-amber-900 dark:text-amber-100",
            )}
          >
            {circleEligibility.isPending ? (
              <p className="font-semibold">正在确认建圈资格，确认后即可填写并提交。</p>
            ) : circleEligibility.isError ? (
              <>
                <p className="font-semibold">暂时无法确认建圈资格</p>
                <p className="mt-1">请检查网络后重试；资格未确认前不会提交圈子。</p>
                <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => void circleEligibility.refetch()}>
                  重新检查资格
                </Button>
              </>
            ) : circleEligibility.data && !circleEligibility.data.canCreate ? (
              <>
                <p className="font-semibold">当前账号还不能创建圈子</p>
                <p className="mt-1">{circleEligibility.data.reason}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline"><Link href="/me/badges">查看我的徽章</Link></Button>
                  <Button asChild size="sm" variant="outline"><Link href="/settings/verification">去做学生认证</Link></Button>
                </div>
              </>
            ) : circleEligibility.data?.canCreate ? (
              <>
                <p className="font-semibold text-primary">已具备创建资格</p>
                <p className="mt-1 text-muted-foreground">每人最多创建 1 个长期圈子；圈子名称、简介和分类会公开展示。</p>
              </>
            ) : (
              <p className="font-semibold">正在确认建圈资格，请稍候。</p>
            )}
          </section>
        ) : null}
        <section className="grid gap-5 rounded-[20px] border border-border/60 bg-card p-4">
          {type !== "treehole" ? <label className="grid gap-1.5 text-sm font-medium">
            <span>{definition.titleLabel}{["market", "lost", "create-circle"].includes(type) ? <strong className="ml-1 text-destructive">必填</strong> : null}</span>
            <Input
              aria-label={definition.titleLabel}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
              placeholder={definition.titlePlaceholder}
              className="min-h-12 rounded-[14px] border-border/60 bg-secondary/40 px-3.5 text-base font-semibold shadow-none"
            />
          </label> : null}
          <label className="grid gap-1.5 text-sm font-medium">
            <span>{definition.bodyLabel}{["treehole", "market", "lost", "create-circle"].includes(type) ? <strong className="ml-1 text-destructive">必填</strong> : null}</span>
            <Textarea
              aria-label={definition.bodyLabel}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="min-h-44 rounded-[14px] border-border/60 bg-secondary/40 px-3.5 py-3 text-[15px] leading-7 shadow-none"
              maxLength={type === "treehole" ? 360 : type === "create-circle" ? 180 : 2_000}
              placeholder={definition.bodyPlaceholder}
            />
            <span className="flex items-start justify-between gap-3 text-xs font-normal leading-5 text-muted-foreground"><span>{definition.bodyGuide}</span><span className="shrink-0">{body.length}/{type === "treehole" ? 360 : type === "create-circle" ? 180 : 2_000}</span></span>
          </label>
        </section>
        {type === "market" ? (
          <section className="theme-card grid gap-4 rounded-[22px] p-4">
            <SegmentedField label="分类" value={fields.category || "教材"} options={["数码", "教材", "生活", "美妆", "服饰", "运动", "其他"]} onChange={(value) => setFields((current) => ({ ...current, category: value }))} />
            <SegmentedField label="成色" value={fields.condition || "九成新"} options={["全新", "九成新", "轻微使用", "有瑕疵"]} onChange={(value) => setFields((current) => ({ ...current, condition: value }))} />
            <FeatureFields
              bare
              fields={fields}
              setFields={setFields}
              items={[
                ["price", "售价"],
                ["originalPrice", "原价（选填）"],
                ["location", "校内面交区域"],
              ]}
            />
          </section>
        ) : type === "errand" ? (
          <CampusRealLifePublishFields
            type="errand"
            fields={fields}
            campusPlaceId={campusPlaceId}
            campusPlaceLabel={campusPlaceLabel}
            onFieldsChange={(patch) => setFields((current) => ({ ...current, ...patch }))}
            onPlaceChange={(place) => {
              setCampusPlaceId(place?.id ?? null);
              setCampusPlaceLabel(place?.canonicalName ?? "");
            }}
          />
        ) : type === "skills" ? (
          <FeatureFields
            fields={fields}
            setFields={setFields}
            items={[
              ["serviceMode", "服务方式"],
              ["price", "价格或方式"],
              ["availableTime", "可预约时间"],
            ]}
          />
        ) : type === "buddy" ? (
          <CampusRealLifePublishFields
            type="buddy"
            fields={fields}
            campusPlaceId={campusPlaceId}
            campusPlaceLabel={campusPlaceLabel}
            onFieldsChange={(patch) => setFields((current) => ({ ...current, ...patch }))}
            onPlaceChange={(place) => {
              setCampusPlaceId(place?.id ?? null);
              setCampusPlaceLabel(place?.canonicalName ?? "");
            }}
          />
        ) : type === "lost" ? (
          <section className="theme-card grid gap-3 rounded-[22px] p-4">
            <SegmentedField
              label="发布类型"
              value={fields.kind || "lost"}
              options={["lost", "found"]}
              optionLabels={{ lost: "我丢了", found: "我捡到" }}
              onChange={(value) => setFields((current) => ({ ...current, kind: value }))}
            />
            <FeatureFields
              bare
              fields={fields}
              setFields={setFields}
              items={[
                ["location", "地点"],
                ["happenedAt", "时间"],
              ]}
            />
          </section>
        ) : type === "create-circle" ? (
          <FeatureFields
            fields={fields}
            setFields={setFields}
            items={[
              ["slug", "英文地址（可留空自动生成）"],
              ["category", "分类"],
            ]}
          />
        ) : null}
        {definition.riskTip ? <p className="rounded-[16px] bg-secondary/45 p-3 text-xs leading-5 text-muted-foreground">{definition.riskTip}</p> : null}
        {type === "create-circle" && circleValidation ? <div className={`rounded-[16px] p-3 text-sm ${circleValidation.allowed ? "bg-primary/10 text-primary" : "bg-amber-500/12 text-amber-800 dark:text-amber-200"}`}><p className="font-semibold">{circleValidation.allowed ? "适合创建长期圈子" : "更适合使用现有入口"}</p><p className="mt-1 text-xs leading-5">{circleValidation.message}</p>{circleValidation.suggestedHref ? <Button asChild size="sm" variant="outline" className="mt-2 rounded-[10px]"><Link href={circleValidation.suggestedHref}>前往建议入口</Link></Button> : null}</div> : null}
        {type !== "create-circle" ? (
          <>
            <section className="theme-card rounded-[22px] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">图片</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    最多 9 张；展示顺序与这里一致，第一张会作为首图
                  </p>
                </div>
                <label
                  className={`flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[13px] px-3 text-sm font-semibold ${
                    platformRuntime.readOnly
                      ? "cursor-not-allowed bg-muted text-muted-foreground"
                      : "cursor-pointer bg-primary text-primary-foreground"
                  }`}
                >
                  <ImagePlus className="size-4" />
                  选择图片
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    disabled={platformRuntime.readOnly}
                    onChange={(e) => addFiles(e.target.files)}
                  />
                </label>
              </div>
              {files.length ? (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {files.map((item, index) => (
                    <div
                      key={item.key}
                      className="relative aspect-square overflow-hidden rounded-[12px]"
                    >
                      <img
                        src={item.url}
                        alt={`${item.name} ${index + 1}`}
                        className="size-full object-cover"
                      />
                      {index === 0 ? (
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-black/60 px-2 py-1 text-[10px] font-bold text-white">封面</span>
                      ) : (
                        <button
                          type="button"
                          className="press absolute left-1.5 top-1.5 min-h-11 rounded-full bg-black/60 px-3 text-[10px] font-bold text-white"
                          onClick={() => setCover(index)}
                        >
                          设为封面
                        </button>
                      )}
                      <div className="absolute inset-x-1 bottom-1 flex justify-between">
                        <button
                          type="button"
                          aria-label="前移"
                          className="press flex size-11 items-center justify-center rounded-[10px] bg-black/60 text-white"
                          onClick={() => move(index, -1)}
                        >
                          <ChevronLeft className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="删除"
                          className="press flex size-11 items-center justify-center rounded-[10px] bg-black/60 text-white"
                          onClick={() =>
                            setFiles((v) => v.filter((_, i) => i !== index))
                          }
                        >
                          <Trash2 className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="后移"
                          className="press flex size-11 items-center justify-center rounded-[10px] bg-black/60 text-white"
                          onClick={() => move(index, 1)}
                        >
                          <ChevronRight className="size-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          </>
        ) : null}
        <button
          type="button"
          aria-expanded={detailsOpen}
          aria-controls="server-publishing-settings"
          className="tap-feedback flex min-h-12 items-center justify-between gap-3 rounded-[16px] bg-secondary/35 px-4 text-left"
          onClick={() => setDetailsOpen((value) => !value)}
        >
          <span className="min-w-0">
            <strong className="block text-sm">{type === "create-circle" ? "圈子补充信息" : "发布设置"}</strong>
            <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
              {type === "create-circle" ? "标签与其他可选信息" : settingsSummary}
            </span>
          </span>
          {detailsOpen ? <ChevronUp className="size-4 shrink-0 text-muted-foreground" /> : <ChevronDown className="size-4 shrink-0 text-muted-foreground" />}
        </button>
        {detailsOpen ? (
          <section id="server-publishing-settings" className="grid gap-4">
            <label className="grid gap-1.5 rounded-[18px] border border-border/60 bg-card p-4 text-sm font-medium">
              标签
              <Input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="用逗号分隔，最多 10 个" />
            </label>
            {type !== "create-circle" ? (
              <PublishingOptionsPanel
                type={type}
                visibility={visibility}
                commentPermission={commentPermission}
                contentDisclosure={contentDisclosure}
                sourceNote={sourceNote}
                locationLabel={locationLabel}
                scheduledAt={scheduledAt}
                contacts={contacts.data ?? []}
                coauthorAccountIds={coauthorAccountIds}
                showLocationField={type !== "errand" && type !== "buddy"}
                aiDisclosureVisible={aiDisclosurePublic}
                onVisibilityChange={setVisibility}
                onCommentPermissionChange={setCommentPermission}
                onContentDisclosureChange={setContentDisclosure}
                onSourceNoteChange={setSourceNote}
                onLocationLabelChange={setLocationLabel}
                onScheduledAtChange={setScheduledAt}
                onCoauthorsChange={setCoauthorAccountIds}
              />
            ) : null}
          </section>
        ) : null}
        {type !== "create-circle" ? (
          <div className="grid grid-cols-3 gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-[14px]"
              onClick={() => setPreviewOpen(true)}
            >
              <Eye className="size-4" />预览
            </Button>
            <Button
              asChild
              type="button"
              variant="outline"
              className="min-h-11 rounded-[14px]"
            >
              <Link href="/creator-center?tab=drafts">草稿箱</Link>
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11 rounded-[14px]"
              onClick={() => void saveCurrentDraft()}
            >
              保存草稿
            </Button>
          </div>
        ) : null}
        {draftNotice ? (
          <p
            role="status"
            className="hidden rounded-[14px] bg-primary/10 p-3 text-sm font-semibold text-primary sm:block"
          >
            {draftNotice}
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="min-w-0 rounded-[14px] bg-destructive/10 p-3 text-sm text-destructive [overflow-wrap:anywhere]"
          >
            {error}
          </p>
        ) : null}
        {platformRuntime.readOnly ? (
          <p className="hidden text-xs font-semibold text-violet-700 dark:text-violet-200 sm:block">
            {platformRuntime.writeDisabledReason}
          </p>
        ) : !canSubmit ? (
          <p className="hidden text-xs text-muted-foreground sm:block">
            还需补充：{submissionMissingFields.join("、")}
          </p>
        ) : (
          <p className="hidden text-xs font-semibold text-primary sm:block">
            信息已完整，可以发布。
          </p>
        )}
        {busy ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            正在上传图片并发布…
          </p>
        ) : null}
      </form>
      <MobileStickyAction
        message={
          busy
            ? "正在上传图片并发布…"
            : error
              ? error
              : platformRuntime.readOnly
                ? platformRuntime.writeDisabledReason
                : draftNotice
                  ? draftNotice
                  : !canSubmit
                  ? submissionMissingFields.length
                    ? `还需补充：${submissionMissingFields.join("、")}`
                    : circleValidation?.message || "请检查圈子信息"
                  : draftNotice || "信息已完整，可以发布"
        }
        tone={
          error || platformRuntime.readOnly
            ? "error"
            : canSubmit
              ? draftNotice
                ? "success"
                : "ready"
              : "neutral"
        }
      >
        {null}
      </MobileStickyAction>
      <PublishPreviewSheet
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        authorName="当前账号"
        title={title}
        body={body}
        disclosure={contentDisclosure}
        sourceNote={sourceNote}
        locationLabel={type === "errand" || type === "buddy"
          ? [campusPlaceLabel, fields.locationNote].filter(Boolean).join(" · ")
          : locationLabel}
        visibilityLabel={visibility === "public" ? "公开" : visibility === "followers" ? "关注者可见" : "仅自己可见"}
        scheduledLabel={scheduledAt ? `${scheduledAt.replace("T", " ")}（北京时间）` : undefined}
        media={files.length ? (
          <div className="grid grid-cols-3 gap-1.5 overflow-hidden rounded-[15px]">
            {files.slice(0, 6).map((item, index) => (
              <div key={item.key} className="relative aspect-square overflow-hidden bg-secondary">
                {item.url ? <img src={item.url} alt={`预览图片 ${index + 1}`} className="size-full object-cover" /> : null}
                {index === 0 ? <span className="absolute left-1 top-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">封面</span> : null}
              </div>
            ))}
          </div>
        ) : undefined}
      />
      <MockSheet
        open={typeSheetOpen}
        title="选择发布类型"
        description="先选去向，再只填写真正需要的信息。"
        surface="solid"
        onClose={() => setTypeSheetOpen(false)}
      >
        <div className="grid grid-cols-2 gap-2.5 pb-1">
          {PUBLISH_GROUP_ORDER.map((group) => {
            const items = publicPublishTypes.filter((item) => PUBLISH_DEFINITIONS[item].group === group);
            if (!items.length) return null;
            return (
              <section key={group} className="contents">
                <p className="sr-only">{group}</p>
                <div className="contents">
                  {items.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={type === item}
                      className={cn("press flex min-h-28 flex-col justify-center gap-2 rounded-[20px] border p-3.5 text-left text-sm font-bold transition-colors", item === "treehole" ? "border-letter bg-letter text-letter-foreground" : type === item ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-foreground", item === "treehole" && type === item && "ring-2 ring-primary ring-offset-2 ring-offset-background")}
                      onClick={() => selectType(item)}
                    >
                      <span className="flex items-center gap-2"><span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", item === "treehole" ? "bg-letter-foreground/60" : "bg-primary")} />{PUBLISH_DEFINITIONS[item].label}</span>
                      <span aria-hidden="true" className={cn("text-xs font-normal leading-5", item === "treehole" ? "text-letter-foreground/70" : "text-muted-foreground")}>{PUBLISH_DEFINITIONS[item].hint}</span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </MockSheet>
    </div>
  );
}

function SegmentedField({
  label,
  value,
  options,
  optionLabels,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  optionLabels?: Record<string, string>;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            className={`min-h-10 rounded-full border px-3 text-sm font-semibold ${value === option ? "border-primary bg-primary/10 text-primary" : "border-border bg-background text-muted-foreground"}`}
            onClick={() => onChange(option)}
          >
            {optionLabels?.[option] ?? option}
          </button>
        ))}
      </div>
    </div>
  );
}

function FeatureFields({
  fields,
  setFields,
  items,
  bare = false,
}: {
  fields: Record<string, string>;
  setFields: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  items: string[][];
  bare?: boolean;
}) {
  const content = (
    <div className="grid gap-3">
      {items.map(([key, label]) => (
        <label key={key} className="grid gap-1.5 text-sm font-medium">
          {label}
          <Input
            value={fields[key] ?? ""}
            maxLength={60}
            onChange={(e) =>
              setFields((v) => ({ ...v, [key]: e.target.value }))
            }
          />
        </label>
      ))}
    </div>
  );
  return bare ? (
    content
  ) : (
    <section className="theme-card rounded-[22px] p-4">{content}</section>
  );
}
