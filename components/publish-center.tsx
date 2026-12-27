"use client";

import type { FormEvent, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  PenLine,
  PlusCircle,
  ShieldCheck,
} from "lucide-react";

import { MobileShell } from "@/components/mobile-shell";
import { PublishDestination } from "@/components/publish-destination";
import { CirclePublishPicker } from "@/components/circle-publish-picker";
import { CampusRealLifePublishFields } from "@/components/campus-real-life-publish-fields";
import { MobileStickyAction } from "@/components/mobile-sticky-action";
import { PublishingOptionsPanel } from "@/components/publishing-options-panel";
import { PublishPreviewSheet } from "@/components/publish-preview-sheet";
import { MediaUploader } from "@/components/media-uploader";
import { MediaImage } from "@/components/media-image";
import { MockSheet } from "@/components/mock-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMockStore } from "@/hooks/use-mock-store";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import type { Circle, CircleFeatureType, HomeFeedItem } from "@/lib/mock-data";
import { circles, getAllUsers, getCurrentUserId } from "@/lib/mock-data";
import { getAllCircles } from "@/lib/mock-store";
import type { MockDraftType } from "@/lib/mock-store";
import type { MediaAsset } from "@/lib/media-types";
import {
  CONTENT_PUBLISH_TYPES,
  PUBLISH_DEFINITIONS,
  PUBLISH_GROUP_ORDER,
  publishDefinition,
  type PublishType,
} from "@/lib/publish-definitions";
import { cn } from "@/lib/utils";
import { getCircleCreationEligibility, validateCircleCandidate } from "@/lib/circle-governance";
import { toCirclePublishTarget } from "@/lib/circle-publishing";
import type { NetworkContactViewModel } from "@/lib/network";
import {
  isFeaturePublic,
  isPublishTypeAvailable,
  isPublishTypePublic,
} from "@/lib/platform-features";
import {
  BUDDY_CATEGORIES,
  CAMPUS_HELP_CATEGORIES,
  helpDeadlineForUrgency,
  type CampusHelpUrgency,
} from "@/lib/campus-real-life";
import {
  hasCustomPublishingOptions,
  publishingOptionsSummary,
  shanghaiLocalInputToIso,
  type CommentPermission,
  type ContentDisclosure,
} from "@/lib/publishing";

type LostKind = "lost" | "found";

type PublishForm = {
  title: string;
  body: string;
  circleSlug: string;
  name: string;
  category: string;
  tags: string[];
  price: string;
  originalPrice: string;
  condition: string;
  location: string;
  start: string;
  end: string;
  deadline: string;
  urgency: string;
  time: string;
  people: string;
  preference: string;
  lostKind: LostKind;
  lostTime: string;
  serviceMode: string;
  availableTime: string;
  expiresIn: string;
  anonymous: boolean;
  access: "public" | "followers" | "private";
  commentPermission: CommentPermission;
  contentDisclosure: ContentDisclosure;
  sourceNote: string;
  locationLabel: string;
  campusPlaceId: string;
  campusPlaceLabel: string;
  scheduledAt: string;
  coauthorAccountIds: string[];
  rules: string;
};

const aliases: Record<string, PublishType> = {
  post: "daily",
  hall: "daily",
  daily: "daily",
  circle: "circle",
  market: "market",
  errand: "errand",
  skills: "skills",
  skill: "skills",
  buddy: "buddy",
  companion: "buddy",
  game: "buddy",
  lost: "lost",
  "lost-found": "lost",
  treehole: "treehole",
  "create-circle": "create-circle",
  group: "create-circle",
  "create-group": "create-circle",
};

const circleCategories: Circle["category"][] = [
  "学习",
  "语言",
  "游戏",
  "生活",
  "动漫",
  "cos",
];

const categories = {
  daily: ["校园日常", "课程交流", "语言学习", "食堂吐槽", "新生专区"],
  market: ["教材资料", "数码产品", "宿舍好物", "服饰鞋包", "其他"],
  errand: [...CAMPUS_HELP_CATEGORIES],
  skills: ["游戏陪玩", "PPT", "美工修图", "英语口语", "编程答疑", "摄影", "简历修改"],
  buddy: [...BUDDY_CATEGORIES],
  lost: ["校园卡", "雨伞", "耳机", "证件", "书本", "其他"],
  treehole: ["吐槽", "求安慰", "开心", "迷茫", "恋爱", "学习压力", "宿舍关系"],
};

const suggestedTags = {
  daily: ["广外", "饭堂", "课程", "图书馆", "新生"],
  circle: ["圈内讨论", "经验分享", "求助", "打卡"],
  market: ["可小刀", "自提", "同校优先", "今晚可取", "九成新"],
  errand: ["急单", "顺路", "轻任务", "可商量"],
  skills: ["可线上", "可线下", "接急单", "同学院优先"],
  buddy: ["轻松局", "长期", "周末", "欢迎新同学"],
  lost: ["线索求助", "已登记", "急寻", "待认领"],
  treehole: ["匿名", "想听建议", "考试周", "不吵架"],
};

const expiryOptions = ["2 小时", "5 小时", "今天内", "7 天", "30 天"];
const expirableTypes: PublishType[] = ["market", "errand", "buddy", "lost"];

function defaultCategoryForType(type: PublishType) {
  if (type === "create-circle") return circleCategories[0];
  if (type === "circle") return "圈内讨论";
  return categories[type as keyof typeof categories]?.[0] ?? "校园日常";
}

function buildInitialForm(defaultCircle?: string): PublishForm {
  return {
    title: "",
    body: "",
    circleSlug: defaultCircle || "",
    name: "",
    category: "校园日常",
    tags: [],
    price: "",
    originalPrice: "",
    condition: "九成新",
    location: "",
    start: "",
    end: "",
    deadline: "",
    urgency: "普通",
    time: "",
    people: "2",
    preference: "",
    lostKind: "lost",
    lostTime: "",
    serviceMode: "",
    availableTime: "",
    expiresIn: "7 天",
    anonymous: false,
    access: "public",
    commentPermission: "everyone",
    contentDisclosure: "original",
    sourceNote: "",
    locationLabel: "",
    campusPlaceId: "",
    campusPlaceLabel: "",
    scheduledAt: "",
    coauthorAccountIds: [],
    rules: "",
  };
}

function sanitizeFromHref(value?: string | null) {
  if (!value) return undefined;
  if (!value.startsWith("/") || value.startsWith("//")) return undefined;
  return value;
}

function getPublishReturnHref(type: PublishType, circleSlug?: string, fromHref?: string) {
  const safeFrom = sanitizeFromHref(fromHref);
  if (safeFrom) return safeFrom;

  if (type === "circle" && circleSlug) {
    return `/circles/${circleSlug}`;
  }

  return publishDefinition(type).destinationHref;
}

function splitTags(value: string) {
  return value
    .split(/[,\s#，、]+/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function Field({
  label,
  children,
  required = false,
}: {
  label: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="grid gap-2 text-sm font-semibold">
      <span>
        {label}
        {required ? <span className="ml-1 text-destructive">必填</span> : null}
      </span>
      {children}
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <p className="text-sm font-bold">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            className={cn(
              "chip-a",
              value === option
                ? "chip-a-active"
                : "border border-border/45 bg-card/80",
            )}
            onClick={() => onChange(option)}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

function PublishSwitch({ checked }: { checked: boolean }) {
  return (
    <span
      aria-pressed={checked}
      className={cn("flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition", checked ? "bg-primary" : "bg-muted")}
    >
      <span className={cn("size-6 rounded-full bg-background shadow-sm transition", checked && "translate-x-6")} />
    </span>
  );
}

export function PublishCenter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const bootstrap = useAppBootstrap();
  const featureRollouts = bootstrap.data?.features;
  const queryType = searchParams.get("type");
  const queryCircle = searchParams.get("circle") || undefined;
  const queryDraft = searchParams.get("draft") || undefined;
  const queryFrom = searchParams.get("from");
  const returnDraftId = searchParams.get("returnDraft");
  const initialType = aliases[queryType || ""] ?? "daily";

  const [activeType, setActiveType] = useState<PublishType>(initialType);
  const [form, setForm] = useState<PublishForm>(() => buildInitialForm(queryCircle));
  const [tagDraft, setTagDraft] = useState("");
  const [error, setError] = useState("");
  const [submittedItem, setSubmittedItem] = useState<HomeFeedItem | null>(null);
  const [submittedCircle, setSubmittedCircle] = useState<Circle | null>(null);
  const [publishPhase, setPublishPhase] = useState<"editing" | "success">("editing");
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [loadedDraftId, setLoadedDraftId] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState("");
  const [typeSheetOpen, setTypeSheetOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  // 发布页自动暂存：编辑中每隔一段时间把内容写进本地草稿箱，避免误关页面丢稿。
  const autoDraftIdRef = useRef<string | null>(null);
  const lastAutosavedRef = useRef("");
  const publishedRef = useRef(false);
  const { state, addPost, createCircle, publishFunctionContent, saveDraft } = useMockStore();
  const publicPublishTypes = useMemo(
    () =>
      CONTENT_PUBLISH_TYPES.filter((type) =>
        isPublishTypePublic(featureRollouts, type),
      ),
    [featureRollouts],
  );
  const circleCreationPublic = isPublishTypePublic(
    featureRollouts,
    "create-circle",
  );
  const anonymousPublic = isFeaturePublic(featureRollouts, "anonymous");
  const aiDisclosurePublic = isFeaturePublic(
    featureRollouts,
    "aiDisclosureUi",
  );

  useEffect(() => {
    if (!bootstrap.data || isPublishTypeAvailable(featureRollouts, activeType))
      return;
    setActiveType("daily");
    setForm(buildInitialForm());
    setError("该发布能力当前已暂停，已为你切换到发布日常。");
  }, [activeType, bootstrap.data, featureRollouts]);

  useEffect(() => {
    if (
      aiDisclosurePublic ||
      (form.contentDisclosure !== "ai_assisted" &&
        form.contentDisclosure !== "ai_generated")
    )
      return;
    setForm((current) => ({ ...current, contentDisclosure: "original" }));
  }, [aiDisclosurePublic, form.contentDisclosure]);
  const allUsers = useMemo(() => getAllUsers(), []);
  const mockContacts = useMemo<NetworkContactViewModel[]>(
    () =>
      [
        ...new Set([
          ...state.followingIds,
          ...state.conversations
            .filter((item) => item.tab === "dm")
            .map((item) => item.targetId),
        ]),
      ].flatMap((userId) => {
        const user = allUsers.find((item) => item.id === userId);
        if (!user || userId === state.profile.id) return [];
        const mutual = state.followers.includes(userId);
        const existingContact = state.conversations.some(
          (item) => item.tab === "dm" && item.targetId === userId,
        );
        if (!mutual && !existingContact) return [];
        if (
          state.blockedUserIds.includes(userId) ||
          state.viewerStateByUser[userId]?.blockedUserIds.includes(state.profile.id)
        )
          return [];
        const preference = state.userRemarks[userId];
        const remarkName = preference?.remarkName?.trim() ?? "";
        const displayName = remarkName || user.profile.nickname;
        return [{
          accountId: `mock-account-${userId}`,
          userId,
          handle: user.profile.handle.replace(/^@/, ""),
          nickname: user.profile.nickname,
          displayName,
          remarkName,
          initials: user.profile.initials,
          bio: user.profile.bio,
          avatarUrl: null,
          identityStatus: user.campusAccessStatus ?? "unverified",
          identityMark: null,
          relationship: mutual ? "mutual" : "following",
          pinned: preference?.pinned ?? false,
          sortName: displayName,
          conversationId: state.conversations.find(
            (item) => item.tab === "dm" && item.targetId === userId,
          )?.id ?? null,
        } satisfies NetworkContactViewModel];
      }),
    [allUsers, state],
  );
  const circleCreationEligibility = useMemo(
    () => getCircleCreationEligibility(state, getCurrentUserId()),
    [state],
  );
  const availableCircles = useMemo(
    () => getAllCircles(state).filter((circle) => circle.type !== "official"),
    [state],
  );
  const publishTargets = useMemo(() => {
    const viewer = { id: state.profile.id, joinedCircleSlugs: state.joinedCircleSlugs };
    return availableCircles
      .map((circle) => toCirclePublishTarget(circle, viewer))
      .filter((target): target is NonNullable<typeof target> => Boolean(target));
  }, [availableCircles, state.joinedCircleSlugs, state.profile.id]);
  const circleValidation = useMemo(
    () =>
      activeType === "create-circle" && form.name.trim().length >= 2
        ? validateCircleCandidate(
            {
              name: form.name,
              category: form.category,
              description: form.body,
              tags: form.tags,
            },
            getAllCircles(state).map((circle) => ({
              name: circle.name,
              slug: circle.slug,
              category: circle.category,
            })),
          )
        : null,
    [activeType, form.body, form.category, form.name, form.tags, state],
  );

  useEffect(() => {
    setActiveType(initialType);
    setSubmittedItem(null);
    setSubmittedCircle(null);
    setPublishPhase("editing");
    if (queryCircle) {
      setForm((current) => ({ ...current, circleSlug: queryCircle }));
    }
    setForm((current) => ({
      ...current,
      category: defaultCategoryForType(initialType),
      anonymous: initialType === "treehole",
    }));
    if (expirableTypes.includes(initialType)) {
      setForm((current) => ({
        ...current,
        expiresIn:
          initialType === "errand"
            ? "5 小时"
            : initialType === "lost" || initialType === "market"
              ? "30 天"
              : "今天内",
      }));
    }
  }, [initialType, queryCircle]);

  useEffect(() => {
    if (!queryDraft || loadedDraftId === queryDraft) return;

    const draft = state.drafts.find((item) => item.id === queryDraft);
    if (!draft) return;

    const payload = draft.payload as Partial<{
      form: Partial<PublishForm>;
      imageAdded: boolean;
      mediaAssets: MediaAsset[];
      tagDraft: string;
    }>;

    setActiveType(draft.type);
    const restoredForm: PublishForm = {
      ...buildInitialForm(draft.circleSlug ?? queryCircle),
      ...(payload.form ?? {}),
      circleSlug: draft.circleSlug ?? payload.form?.circleSlug ?? queryCircle ?? buildInitialForm().circleSlug,
    };
    setForm(restoredForm);
    setMediaAssets(Array.isArray(payload.mediaAssets) ? payload.mediaAssets : []);
    setTagDraft(typeof payload.tagDraft === "string" ? payload.tagDraft : "");
    setSubmittedItem(null);
    setSubmittedCircle(null);
    setPublishPhase("editing");
    setError("");
    setDraftNotice("");
    setDetailsOpen(
      restoredForm.tags.length > 0 ||
        hasCustomPublishingOptions({
          visibility: restoredForm.access,
          commentPermission: restoredForm.commentPermission,
          contentDisclosure: restoredForm.contentDisclosure,
          sourceNote: restoredForm.sourceNote,
          locationLabel:
            draft.type === "errand" || draft.type === "buddy"
              ? restoredForm.campusPlaceLabel
              : restoredForm.locationLabel,
          scheduledAt: restoredForm.scheduledAt,
          coauthorCount: restoredForm.coauthorAccountIds.length,
        }),
    );
    setLoadedDraftId(queryDraft);
  }, [loadedDraftId, queryDraft, queryCircle, state.drafts]);

  useEffect(() => {
    if (activeType !== "circle" || queryCircle) return;
    setForm((current) => {
      if (current.circleSlug || !publishTargets[0]) return current;
      return { ...current, circleSlug: publishTargets[0].slug };
    });
  }, [activeType, publishTargets, queryCircle]);

  const selectedCircle = useMemo(
    () => availableCircles.find((circle) => circle.slug === form.circleSlug && publishTargets.some((target) => target.slug === circle.slug)),
    [availableCircles, form.circleSlug, publishTargets],
  );
  const blockedCircle = useMemo(
    () => activeType === "circle" && form.circleSlug && !selectedCircle
      ? availableCircles.find((circle) => circle.slug === form.circleSlug)
      : undefined,
    [activeType, availableCircles, form.circleSlug, selectedCircle],
  );
  const sourceReturnHref = useMemo(
    () => getPublishReturnHref(activeType, selectedCircle?.slug ?? form.circleSlug, queryFrom ?? undefined),
    [activeType, form.circleSlug, queryFrom, selectedCircle?.slug],
  );
  const publishingLocationLabel =
    activeType === "errand" || activeType === "buddy"
      ? [form.campusPlaceLabel, form.location].filter(Boolean).join(" · ")
      : form.locationLabel;
  const settingsSummary = publishingOptionsSummary({
    visibility: form.access,
    commentPermission: form.commentPermission,
    contentDisclosure: form.contentDisclosure,
    scheduledAt: form.scheduledAt,
    locationLabel: publishingLocationLabel,
    coauthorCount: form.coauthorAccountIds.length,
  });
  const publishingMissingFields =
    activeType === "create-circle"
      ? []
      : [
          form.contentDisclosure === "repost" &&
            !form.sourceNote.trim() &&
            "转载来源",
          form.scheduledAt &&
            !shanghaiLocalInputToIso(form.scheduledAt) &&
            "有效的定时发布时间",
        ].filter(Boolean) as string[];
  const publishingMetadataValid = publishingMissingFields.length === 0;

  useEffect(() => {
    if (!publishingMetadataValid && !detailsOpen) setDetailsOpen(true);
  }, [detailsOpen, publishingMetadataValid]);

  function update<K extends keyof PublishForm>(key: K, value: PublishForm[K]) {
    if (publishPhase === "success") return;
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
  }

  function selectPublishType(type: PublishType) {
    setActiveType(type);
    setForm((current) => ({
      ...current,
      category: defaultCategoryForType(type),
      anonymous: type === "treehole",
      scheduledAt: ["market", "errand", "lost"].includes(type)
        ? ""
        : current.scheduledAt,
      campusPlaceId: type === "errand" || type === "buddy" ? current.campusPlaceId : "",
      campusPlaceLabel: type === "errand" || type === "buddy" ? current.campusPlaceLabel : "",
      expiresIn: type === "errand" ? "5 小时" : type === "buddy" ? "今天内" : expirableTypes.includes(type) ? "30 天" : current.expiresIn,
    }));
    setError("");
    setSubmittedItem(null);
    setSubmittedCircle(null);
    setPublishPhase("editing");
    setDetailsOpen(false);
    setTypeSheetOpen(false);
  }

  function toggleTag(tag: string) {
    update("tags", form.tags.includes(tag) ? form.tags.filter((item) => item !== tag) : [...form.tags, tag].slice(0, 8));
  }

  function addTypedTag() {
    const tags = splitTags(tagDraft);
    if (tags.length === 0) return;
    update("tags", Array.from(new Set([...form.tags, ...tags])).slice(0, 8));
    setTagDraft("");
  }

  function canPublish() {
    return publishPhase !== "success" &&
      missingFields().length === 0 &&
      publishingMetadataValid &&
      circleValidation?.allowed !== false;
  }

  function missingFields() {
    const hasContent = Boolean(form.title.trim() || form.body.trim());
    if (activeType === "create-circle")
      return [!form.name.trim() && "圈子名称", !form.body.trim() && "圈子介绍"].filter(Boolean) as string[];
    if (activeType === "treehole") return form.body.trim() ? [] : ["树洞内容"];
    if (activeType === "circle")
      return [!selectedCircle && "圈子", !form.body.trim() && "正文"].filter(Boolean) as string[];
    if (activeType === "market")
      return [!form.title.trim() && "商品名称", !form.body.trim() && "商品描述", !form.price.trim() && "价格", !form.location.trim() && "面交区域"].filter(Boolean) as string[];
    if (activeType === "errand")
      return [!hasContent && "需求说明", !form.campusPlaceId && "交接地点"].filter(Boolean) as string[];
    if (activeType === "skills")
      return [!hasContent && "服务标题或说明", !form.serviceMode.trim() && "服务方式", !form.availableTime.trim() && "可约时间"].filter(Boolean) as string[];
    if (activeType === "buddy")
      return [!hasContent && "活动说明", !form.start.trim() && "开始时间", !form.campusPlaceId && "集合地点", !form.people.trim() && "总人数"].filter(Boolean) as string[];
    if (activeType === "lost")
      return [!form.title.trim() && "物品名称", !form.body.trim() && "物品特征", !form.location.trim() && "地点", !form.lostTime.trim() && "时间"].filter(Boolean) as string[];
    return form.body.trim() ? [] : ["正文"];
  }

  function canSaveDraft() {
    return activeType !== "create-circle";
  }

  function baseTitle() {
    return form.title.trim() || form.name.trim() || form.body.trim().slice(0, 28) || PUBLISH_DEFINITIONS[activeType].label;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const scheduledIso = form.scheduledAt
      ? shanghaiLocalInputToIso(form.scheduledAt)
      : null;
    if (activeType !== "create-circle" && form.contentDisclosure === "repost" && !form.sourceNote.trim()) {
      setDetailsOpen(true);
      setError("转载内容需要填写来源说明。");
      return;
    }
    if (activeType !== "create-circle" && form.scheduledAt && !scheduledIso) {
      setDetailsOpen(true);
      setError("定时发布时间格式无效。");
      return;
    }
    if (activeType === "buddy") {
      const startsAt = shanghaiLocalInputToIso(form.start);
      const endsAt = form.end ? shanghaiLocalInputToIso(form.end) : null;
      const targetPeople = Number(form.people);
      if (!startsAt) {
        setError("请选择有效的搭子开始时间。");
        return;
      }
      if (endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
        setError("结束时间必须晚于开始时间。");
        return;
      }
      if (!Number.isInteger(targetPeople) || targetPeople < 2 || targetPeople > 12) {
        setError("搭子总人数需要填写 2 到 12 的整数。");
        return;
      }
    }

    if (!canPublish()) {
      setError(`请先补充：${missingFields().join("、")}。`);
      return;
    }

    if (activeType === "create-circle") {
      if (!circleCreationEligibility.canCreate) {
        setError(circleCreationEligibility.reason);
        return;
      }
      if (circleValidation && !circleValidation.allowed) {
        setError(circleValidation.message);
        return;
      }
      const circle = createCircle({
        name: form.name,
        category: form.category as Circle["category"],
        description: form.body,
        tags: form.tags,
        access: "public",
        rules: form.rules,
      });
      if (!circle) {
        setError(getCircleCreationEligibility(state, getCurrentUserId()).reason);
        return;
      }
      setSubmittedCircle(circle);
      setSubmittedItem(null);
      setPublishPhase("success");
      return;
    }

    const tags = form.tags.length > 0 ? form.tags : [form.category || PUBLISH_DEFINITIONS[activeType].label];

    if (activeType === "daily" || activeType === "circle" || activeType === "treehole") {
      const circleMode = activeType === "circle";
      const treeholeMode = activeType === "treehole";
      const item = addPost({
        title: baseTitle(),
        body: form.body,
        source: treeholeMode ? "树洞与吐槽" : circleMode ? selectedCircle?.name ?? "圈子" : "大厅动态",
        sourceSlug: treeholeMode ? "treehole" : circleMode ? selectedCircle?.slug : undefined,
        sourceType: treeholeMode ? "feature" : circleMode ? "circle" : "hall",
        featureType: treeholeMode ? "treehole" : undefined,
        summaryMeta: treeholeMode ? `匿名 · ${form.category}` : undefined,
        anonymous: treeholeMode ? true : form.anonymous,
        tags,
        kind: treeholeMode ? "treehole" : circleMode ? "circle" : "post",
        visualTone: treeholeMode ? "mint" : selectedCircle?.accent ?? "teal",
        mediaType: mediaAssets.length ? "image" : "text",
        mediaPlaceholder: mediaAssets.length ? `${mediaAssets.length} 张图片` : PUBLISH_DEFINITIONS[activeType].label,
        mediaAssets,
        meta: treeholeMode ? form.category : PUBLISH_DEFINITIONS[activeType].label,
        hasExplicitTitle: Boolean(form.title.trim()),
        presentation: mediaAssets.length ? "media" : "text",
        limitedAuthor: false,
        publicationState: scheduledIso ? "scheduled" : "published",
        scheduledAt: scheduledIso,
        visibility: form.access,
        commentPermission: form.commentPermission,
        contentDisclosure: form.contentDisclosure,
        sourceNote: form.sourceNote,
        locationLabel: form.locationLabel,
        coauthorIds: form.coauthorAccountIds,
      });
      if (!item) {
        setError("加入圈子后才能发布圈内内容。");
        return;
      }
      setSubmittedItem(item);
      setPublishPhase("success");
      return;
    }

    const featureType = activeType as CircleFeatureType;
    const nowIso = new Date().toISOString();
    const genericExpiresAt = buildExpiresAt(form.expiresIn);
    const helpDeadline = featureType === "errand"
      ? helpDeadlineForUrgency(form.urgency as CampusHelpUrgency, new Date(nowIso)).toISOString()
      : null;
    const buddyStartsAt = featureType === "buddy" ? shanghaiLocalInputToIso(form.start) : null;
    const buddyEndsAt = featureType === "buddy" && form.end ? shanghaiLocalInputToIso(form.end) : null;
    const expiresAt = helpDeadline
      ?? (buddyStartsAt
        ? buddyEndsAt ?? new Date(new Date(buddyStartsAt).getTime() + 6 * 60 * 60 * 1000).toISOString()
        : genericExpiresAt);
    const featureSlug: Record<CircleFeatureType, string> = {
      market: "market",
      errand: "errand",
      skills: "skills",
      buddy: "buddy",
      lost: "lost-found",
      treehole: "treehole",
    };
    const featureSource: Record<CircleFeatureType, string> = {
      market: "二手市场",
      errand: "校园即时互助",
      skills: "同校技能服务",
      buddy: "寻找搭子",
      lost: "失物招领互助",
      treehole: "树洞与吐槽",
    };
    const item = publishFunctionContent({
      title: baseTitle(),
      body: form.body,
      source: featureSource[featureType],
      sourceSlug: featureSlug[featureType],
      sourceType: "feature",
      featureType,
      tags,
      kind: featureType === "market" ? "market" : featureType === "treehole" ? "treehole" : featureType === "buddy" ? "buddy" : "post",
      visualTone: featureType === "market" ? "gold" : featureType === "lost" ? "coral" : "teal",
      mediaType: mediaAssets.length ? "image" : "text",
      mediaPlaceholder: mediaAssets.length ? `${mediaAssets.length} 张图片` : featureSource[featureType],
      mediaAssets,
      meta: featureSource[featureType],
      summaryMeta: buildSummaryMeta(featureType, form),
      anonymous: featureType === "treehole",
      createdAtIso: nowIso,
      expiresAt,
      status: buildInitialStatus(featureType, form),
      functionData: {
        ...buildFunctionData(featureType, form, expiresAt),
        createdAtIso: nowIso,
        expiresAt,
        status: buildInitialStatus(featureType, form),
      },
      publicationState: scheduledIso ? "scheduled" : "published",
      scheduledAt: scheduledIso,
      visibility: form.access,
      commentPermission: form.commentPermission,
      contentDisclosure: form.contentDisclosure,
      sourceNote: form.sourceNote,
      locationLabel: featureType === "errand" || featureType === "buddy"
        ? [form.campusPlaceLabel, form.location].filter(Boolean).join(" · ")
        : form.locationLabel,
      coauthorIds: form.coauthorAccountIds,
    });
    setSubmittedItem(item);
    publishedRef.current = true;
    setPublishPhase("success");
  }

  function saveCurrentDraft(options: { silent?: boolean } = {}) {
    if (!canSaveDraft()) {
      setError("创建圈子暂不支持草稿，请先补齐后提交申请。");
      return undefined;
    }

    const draft = saveDraft({
      id: autoDraftIdRef.current ?? loadedDraftId ?? undefined,
      type: activeType as MockDraftType,
      circleSlug: activeType === "circle" ? selectedCircle?.slug ?? form.circleSlug : undefined,
      title: baseTitle(),
      summary: form.body || PUBLISH_DEFINITIONS[activeType].hint,
      payload: {
        form,
        imageAdded: mediaAssets.length > 0,
        mediaAssets,
        tagDraft,
      },
    });

    setLoadedDraftId(draft.id);
    autoDraftIdRef.current = draft.id;
    setError("");
    setSubmittedItem(null);
    setSubmittedCircle(null);
    setPublishPhase("editing");
    if (!options.silent) setDraftNotice("草稿已保存到本地草稿箱。");
    return draft.id;
  }

  const draftSignature = useMemo(
    () =>
      JSON.stringify([
        activeType,
        form.title.trim(),
        form.body.trim(),
        form.circleSlug,
        mediaAssets.length,
        tagDraft,
      ]),
    [activeType, form.title, form.body, form.circleSlug, mediaAssets.length, tagDraft],
  );

  useEffect(() => {
    if (publishPhase !== "editing" || publishedRef.current) return;
    if (!canSaveDraft()) return;
    if (
      !form.title.trim() &&
      !form.body.trim() &&
      !form.name.trim() &&
      mediaAssets.length === 0 &&
      !tagDraft.trim()
    )
      return;
    if (draftSignature === lastAutosavedRef.current) return;
    const timer = window.setTimeout(() => {
      if (publishedRef.current) return;
      const draftId = saveCurrentDraft({ silent: true });
      if (draftId) lastAutosavedRef.current = draftSignature;
    }, 1500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftSignature, mediaAssets.length, publishPhase, tagDraft]);

  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (publishedRef.current) return;
      const hasContent = Boolean(
        form.title.trim() || form.body.trim() || form.name.trim() || mediaAssets.length,
      );
      if (!hasContent) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [form.title, form.body, form.name, mediaAssets.length]);

  function navigateBetweenPublishAndCircle() {
    if (activeType === "create-circle") {
      router.push(
        queryFrom === "circles"
          ? "/circles?tab=mine"
          : returnDraftId
            ? `/post/new?draft=${encodeURIComponent(returnDraftId)}`
            : "/post/new?type=daily",
      );
      return;
    }
    const shouldSave = Boolean(
      form.title.trim() || form.body.trim() || mediaAssets.length,
    );
    const draftId = shouldSave ? saveCurrentDraft() : loadedDraftId;
    router.push(
      `/post/new?type=create-circle&from=publish${draftId ? `&returnDraft=${encodeURIComponent(draftId)}` : ""}`,
    );
  }

  function continuePublishing() {
    setForm(buildInitialForm(queryCircle));
    setMediaAssets([]);
    setTagDraft("");
    setSubmittedItem(null);
    setSubmittedCircle(null);
    setPublishPhase("editing");
    setError("");
    setDraftNotice("");
  }

  function renderTypeFields() {
    const definition = publishDefinition(activeType);
    if (activeType === "create-circle") {
      return (
        <section className="grid gap-4">
          <div className="accent-card p-4">
            <div className={cn("mb-4 rounded-[18px] p-3 text-sm border", circleCreationEligibility.canCreate ? "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border-[var(--tint-teal-border)]" : "bg-[var(--tint-gold)] text-[#b8861f] border-[var(--tint-gold-border)]")}>
              <p className="font-bold">{circleCreationEligibility.canCreate ? "已具备圈子发起资格" : "暂未获得圈子发起资格"}</p>
              <p className="mt-1 text-xs leading-5">{circleCreationEligibility.reason}</p>
              <div className="mt-3 grid gap-1.5" aria-label="圈子发起资格进度">
                {circleCreationEligibility.badgeRequirements.map((requirement) => (
                  <div key={requirement.badgeId} className="flex items-center justify-between gap-3 rounded-[10px] bg-background/45 px-2.5 py-1.5 text-xs">
                    <span className="font-medium">{requirement.earned ? "✓" : "○"} {requirement.name} Lv.1</span>
                    <span className="shrink-0 tabular-nums">{requirement.current}/{requirement.threshold}{requirement.unit}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs leading-5">学生认证 {circleCreationEligibility.studentIdentityVerified ? "已完成" : "未完成"} · 徽章 {circleCreationEligibility.earnedRequiredBadgeCount}/{circleCreationEligibility.requiredBadgeCount} · 名额 {circleCreationEligibility.activeOwnedCount}/{circleCreationEligibility.totalQuota}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="accent-icon size-12 rounded-[18px]">
                <PlusCircle className="size-6" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-black">{definition.label}</h2>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">{definition.purpose}</p>
              </div>
            </div>
          </div>
          <Field label={definition.titleLabel} required>
            <Input aria-label={definition.titleLabel} value={form.name} className="h-12 rounded-[18px] border-border/45 bg-secondary/40 shadow-sm" placeholder={definition.titlePlaceholder} onChange={(event) => update("name", event.target.value)} maxLength={24} />
          </Field>
          <SelectField label="圈子分类" value={form.category} options={circleCategories} onChange={(value) => update("category", value)} />
          <Field label={definition.bodyLabel} required>
            <Textarea aria-label={definition.bodyLabel} value={form.body} className="min-h-[150px] rounded-[22px] border-border/45 bg-secondary/40 shadow-sm" placeholder={definition.bodyPlaceholder} onChange={(event) => update("body", event.target.value)} maxLength={180} />
            <span className="flex justify-between text-xs font-normal text-muted-foreground"><span>{definition.bodyGuide}</span><span>{form.body.length}/180</span></span>
          </Field>
          <div className="accent-card p-3.5 text-sm leading-6 text-muted-foreground">
            新圈子统一公开加入；平台只审核圈子主题与内容规范，不审核普通成员加入。
          </div>
          <Field label="圈子规则">
            <Textarea value={form.rules} className="min-h-[110px] rounded-[20px] border-border/45 bg-secondary/40 shadow-sm" placeholder="例如：不发广告，不公开个人隐私，内容保持和圈子主题相关。" onChange={(event) => update("rules", event.target.value)} maxLength={220} />
          </Field>
          {definition.riskTip ? <p className="accent-card border border-[var(--tint-gold-border)] bg-[var(--tint-gold)] p-3.5 text-xs leading-5 text-[#b8861f]">{definition.riskTip}</p> : null}
          {circleValidation ? <div className={cn("accent-card p-3.5 text-sm border", circleValidation.allowed ? "border-[var(--tint-teal-border)] bg-[var(--tint-teal)] text-[var(--tint-teal-text)]" : "border-[var(--tint-gold-border)] bg-[var(--tint-gold)] text-[#b8861f]")}><p className="font-semibold">{circleValidation.allowed ? "适合创建长期圈子" : "更适合使用现有入口"}</p><p className="mt-1 text-xs leading-5">{circleValidation.message}</p>{circleValidation.suggestedHref ? <Button asChild size="sm" variant="outline" className="mt-2 rounded-full"><Link href={circleValidation.suggestedHref}>前往建议入口</Link></Button> : null}</div> : null}
        </section>
      );
    }

    return (
      <section className="grid gap-4">
        {activeType === "circle" ? (
          <CirclePublishPicker
            targets={publishTargets}
            selectedId={selectedCircle?.slug ?? ""}
            blockedCircleName={blockedCircle?.name}
            onSelect={(target) => update("circleSlug", target.slug)}
          />
        ) : null}

        {activeType !== "treehole" ? (
          <Field label={definition.titleLabel} required={["market", "lost"].includes(activeType)}>
            <Input aria-label={definition.titleLabel} value={form.title} className="h-12 rounded-[18px] border-border/45 bg-secondary/40 shadow-sm" placeholder={definition.titlePlaceholder} onChange={(event) => update("title", event.target.value)} maxLength={42} />
          </Field>
        ) : null}

        <Field label={definition.bodyLabel} required={["treehole", "market", "lost"].includes(activeType)}>
          <Textarea
            aria-label={definition.bodyLabel}
            value={form.body}
            className="min-h-[180px] rounded-[22px] text-[16px] leading-7 border-border/45 bg-secondary/40 shadow-sm"
            placeholder={definition.bodyPlaceholder}
            onChange={(event) => update("body", event.target.value)}
            maxLength={activeType === "treehole" ? 360 : 2000}
          />
          <span className="flex items-start justify-between gap-3 text-xs font-normal leading-5 text-muted-foreground"><span>{definition.bodyGuide}</span><span className="shrink-0">{form.body.length}/{activeType === "treehole" ? 360 : 2000}</span></span>
        </Field>

        {renderSpecificFields()}

        {definition.riskTip ? <div className="accent-card p-3.5 text-xs leading-5 text-muted-foreground">{definition.riskTip}</div> : null}
      </section>
    );
  }

  function renderSpecificFields() {
    if (activeType === "daily") {
      return <SelectField label="分类" value={form.category} options={categories.daily} onChange={(value) => update("category", value)} />;
    }

    if (activeType === "circle") {
      return null;
    }

    if (activeType === "market") {
      return (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label="价格" required><Input value={form.price} className="h-12 rounded-[18px] border-border/45 bg-secondary/40 shadow-sm" placeholder="例如 32 元 / 可小刀" onChange={(event) => update("price", event.target.value)} /></Field>
            <Field label="原价"><Input value={form.originalPrice} className="h-12 rounded-[18px] border-border/45 bg-secondary/40 shadow-sm" placeholder="可选" onChange={(event) => update("originalPrice", event.target.value)} /></Field>
          </div>
          <SelectField label="分类" value={form.category} options={categories.market} onChange={(value) => update("category", value)} />
          <SelectField label="成色" value={form.condition} options={["全新", "九成新", "轻微使用", "有瑕疵"]} onChange={(value) => update("condition", value)} />
          <Field label="交易地点"><Input value={form.location} className="h-12 rounded-[18px] border-border/45 bg-secondary/40 shadow-sm" placeholder="图书馆正门 / 饭堂附近" onChange={(event) => update("location", event.target.value)} /></Field>
        </div>
      );
    }

    if (activeType === "errand") {
      return (
        <CampusRealLifePublishFields
          type="errand"
          fields={{
            helpType: form.category,
            urgency: form.urgency,
            rewardMode: form.preference,
            reward: form.price,
            locationNote: form.location,
          }}
          campusPlaceId={form.campusPlaceId || null}
          campusPlaceLabel={form.campusPlaceLabel}
          onFieldsChange={(patch) => setForm((current) => ({
            ...current,
            ...(patch.helpType !== undefined ? { category: patch.helpType } : {}),
            ...(patch.urgency !== undefined ? { urgency: patch.urgency } : {}),
            ...(patch.rewardMode !== undefined ? { preference: patch.rewardMode } : {}),
            ...(patch.reward !== undefined ? { price: patch.reward } : {}),
            ...(patch.locationNote !== undefined ? { location: patch.locationNote } : {}),
          }))}
          onPlaceChange={(place) => setForm((current) => ({
            ...current,
            campusPlaceId: place?.id ?? "",
            campusPlaceLabel: place?.canonicalName ?? "",
          }))}
        />
      );
    }

    if (activeType === "skills") {
      return (
        <div className="grid gap-3">
          <SelectField label="服务类型" value={form.category} options={categories.skills} onChange={(value) => update("category", value)} />
          <SelectField label="服务方式（必填）" value={form.serviceMode || "请选择"} options={["请选择", "校内线下", "线上", "线上或线下均可"]} onChange={(value) => update("serviceMode", value === "请选择" ? "" : value)} />
          <Field label="价格/方式"><Input value={form.price} className="h-12 rounded-[18px] border-border/45 bg-secondary/40 shadow-sm" placeholder="¥15/小时 / 奶茶一杯 / 免费互助" onChange={(event) => update("price", event.target.value)} /></Field>
          <Field label="可约时间" required><Input value={form.availableTime} className="h-12 rounded-[18px] border-border/45 bg-secondary/40 shadow-sm" placeholder="例如 周三晚 / 周末下午" onChange={(event) => update("availableTime", event.target.value)} /></Field>
        </div>
      );
    }

    if (activeType === "buddy") {
      return (
        <CampusRealLifePublishFields
          type="buddy"
          fields={{
            buddyType: form.category,
            startsAt: form.start,
            endsAt: form.end,
            targetPeople: form.people,
            budget: form.price,
            locationNote: form.location,
            timePreset: form.time,
          }}
          campusPlaceId={form.campusPlaceId || null}
          campusPlaceLabel={form.campusPlaceLabel}
          onFieldsChange={(patch) => setForm((current) => ({
            ...current,
            ...(patch.buddyType !== undefined ? { category: patch.buddyType } : {}),
            ...(patch.startsAt !== undefined ? { start: patch.startsAt } : {}),
            ...(patch.endsAt !== undefined ? { end: patch.endsAt } : {}),
            ...(patch.targetPeople !== undefined ? { people: patch.targetPeople } : {}),
            ...(patch.budget !== undefined ? { price: patch.budget } : {}),
            ...(patch.locationNote !== undefined ? { location: patch.locationNote } : {}),
            ...(patch.timePreset !== undefined ? { time: patch.timePreset } : {}),
          }))}
          onPlaceChange={(place) => setForm((current) => ({
            ...current,
            campusPlaceId: place?.id ?? "",
            campusPlaceLabel: place?.canonicalName ?? "",
          }))}
        />
      );
    }

    if (activeType === "lost") {
      return (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={cn(
                "chip-a h-12",
                form.lostKind === "lost" ? "chip-a-active" : "border border-border/45 bg-card/80",
              )}
              onClick={() => update("lostKind", "lost")}
            >
              我丢了
            </button>
            <button
              type="button"
              className={cn(
                "chip-a h-12",
                form.lostKind === "found" ? "chip-a-active" : "border border-border/45 bg-card/80",
              )}
              onClick={() => update("lostKind", "found")}
            >
              我捡到
            </button>
          </div>
          <SelectField label="物品分类" value={form.category} options={categories.lost} onChange={(value) => update("category", value)} />
          <Field label="丢失/拾到地点" required><Input value={form.location} className="h-12 rounded-[18px] border-border/45 bg-secondary/40 shadow-sm" placeholder="例如 图书馆三楼东侧" onChange={(event) => update("location", event.target.value)} /></Field>
          <Field label="丢失/拾到时间" required><Input value={form.lostTime} className="h-12 rounded-[18px] border-border/45 bg-secondary/40 shadow-sm" placeholder="例如 今天 14:00 左右" onChange={(event) => update("lostTime", event.target.value)} /></Field>
          <div className="accent-card p-3.5 text-xs leading-5 text-muted-foreground">
            不要公开手机号、宿舍号或证件号，联系方式统一引导站内私信。
          </div>
        </div>
      );
    }

    if (activeType === "treehole") {
      return (
        <div className="grid gap-3">
          <SelectField label="情绪标签" value={form.category} options={categories.treehole} onChange={(value) => update("category", value)} />
          <button type="button" className="tap-feedback flex items-center justify-between accent-card p-4 text-left" onClick={() => update("anonymous", !form.anonymous)}>
            <span className="font-bold">匿名发布</span>
            <PublishSwitch checked={form.anonymous} />
          </button>
        </div>
      );
    }

    return null;
  }

  function renderTagHelper() {
    if (activeType === "create-circle") {
      return (
        <Field label="圈子标签">
          <Input value={form.tags.join("、")} className="h-12 rounded-[18px]" placeholder="例如：自习、动漫、摄影" onChange={(event) => update("tags", splitTags(event.target.value))} />
        </Field>
      );
    }

    const tags = suggestedTags[activeType as keyof typeof suggestedTags] ?? suggestedTags.daily;

    return (
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px] font-bold">话题/标签</p>
          <span className="text-xs text-muted-foreground">最多 8 个</span>
        </div>
        <div className="flex min-w-0 items-center gap-2 rounded-[18px] bg-secondary/45 px-3 py-2">
          <span className="shrink-0 text-sm font-black text-primary">#</span>
          <Input
            value={tagDraft}
            className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            placeholder="输入关键字，按 Enter 添加"
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addTypedTag();
              }
            }}
          />
          <Button type="button" size="sm" variant="ghost" className="shrink-0 rounded-full" onClick={addTypedTag}>
            添加
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <button
              key={tag}
              type="button"
              className={cn(
                "tap-feedback rounded-full px-3 py-1.5 text-sm font-semibold",
                form.tags.includes(tag) ? "bg-primary text-primary-foreground" : "bg-secondary/70 text-muted-foreground",
              )}
              onClick={() => toggleTag(tag)}
            >
              #{tag}
            </button>
          ))}
          {form.tags.filter((tag) => !tags.includes(tag)).map((tag) => (
            <button key={tag} type="button" className="tap-feedback rounded-full bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground" onClick={() => toggleTag(tag)}>
              #{tag}
            </button>
          ))}
        </div>
      </div>
    );
  }

  function getSuccessDescription(): string {
    if (activeType === "circle" && selectedCircle)
      return `已发布到「${selectedCircle.name}」，并同步到大厅和个人主页。`;
    return publishDefinition(activeType).success;
  }

  function getManageHref(): string {
    if (submittedCircle) return "/circles";
    return `/creator-center?type=${encodeURIComponent(activeType)}`;
  }

  function getViewContentHref(): string | null {
    if (submittedCircle) return `/circles/${submittedCircle.slug}`;
    if (submittedItem?.detailHref && !submittedItem.detailHref.includes("/posts/local-")) return submittedItem.detailHref;
    if (submittedItem?.sourceSlug) return `/circles/${submittedItem.sourceSlug}`;
    return "/me";
  }

  function renderSuccess() {
    if (publishPhase !== "success" || (!submittedItem && !submittedCircle)) return null;

    const viewHref = getViewContentHref();

    return (
      <section className="accent-card grid gap-4 border-2 border-primary/30 bg-[var(--tint-teal)] p-5">
        <div className="flex items-center gap-4">
          <span className="accent-icon size-12 rounded-full !bg-primary !text-primary-foreground shadow-glowA">
            <Check className="size-6" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-black text-[var(--tint-teal-text)]">{submittedCircle ? "圈子创建成功" : "发布成功"}</h2>
            <p className="mt-1 text-sm text-foreground/80">{getSuccessDescription()}</p>
          </div>
        </div>
        {submittedItem ? (
          <div className="rounded-[18px] bg-card p-3 shadow-cardA">
            <p className="text-sm font-black">{submittedItem.title}</p>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{submittedItem.excerpt}</p>
            {submittedItem.summaryMeta ? <p className="mt-2 text-xs font-bold text-primary">{submittedItem.summaryMeta}</p> : null}
          </div>
        ) : null}
        {submittedCircle ? (
          <div className="rounded-[18px] bg-card p-3 shadow-cardA">
            <p className="text-sm font-black">{submittedCircle.name}</p>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{submittedCircle.description}</p>
          </div>
        ) : null}
        <div className="grid gap-3">
          {viewHref ? (
            <Button asChild className="h-12 rounded-full shadow-glowA text-sm font-bold">
              <Link href={viewHref}>查看内容</Link>
            </Button>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <Button asChild variant="secondary" className="h-12 rounded-full text-sm font-bold">
              <Link href={getManageHref()}>去管理</Link>
            </Button>
            <Button type="button" variant="outline" className="h-12 rounded-full text-sm font-bold" onClick={continuePublishing}>
              继续发布
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <MobileShell>
      <div className="mx-auto w-full max-w-[520px] min-w-0">
        <header className="frosted-nav sticky top-0 z-30 flex h-14 items-center justify-between px-4 shadow-navA">
          <Link href={sourceReturnHref} className="tap-feedback rounded-full px-3 py-2 text-[14px] font-semibold text-muted-foreground hover:bg-secondary/70 border border-border/40 bg-card/50">
            取消
          </Link>
          <h1 className="text-[17px] font-black">发布</h1>
          <Button type="submit" form="publish-form" disabled={!canPublish()} className="hidden h-10 rounded-full px-5 text-sm font-bold shadow-glowA disabled:shadow-none disabled:opacity-45 sm:inline-flex">
            {publishPhase === "success" ? "已完成" : activeType === "lost" ? (form.lostKind === "lost" ? "发布失物信息" : "发布拾物信息") : "发布"}
          </Button>
        </header>

        <form id="publish-form" className="grid gap-4 bg-background px-4 pb-28 pt-4" onSubmit={submit}>

          {publishPhase === "editing" ? (
            <>
              <PublishDestination
                name={activeType === "circle" && selectedCircle ? selectedCircle.name : PUBLISH_DEFINITIONS[activeType].destinationName}
                description={PUBLISH_DEFINITIONS[activeType].purpose}
                typeControl={<button
                    type="button"
                    className="tap-feedback inline-flex min-h-11 shrink-0 items-center gap-1 rounded-[10px] bg-secondary px-3 text-sm"
                    onClick={() => setTypeSheetOpen(true)}
                  >
                    {PUBLISH_DEFINITIONS[activeType].label}
                    <ChevronDown className="size-4" />
                  </button>}
                action={activeType === "create-circle" || circleCreationPublic ? <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-2 rounded-[10px] px-1 text-xs font-semibold text-primary"
                  onClick={navigateBetweenPublishAndCircle}
                >
                  <PlusCircle className="size-4" />
                  {activeType === "create-circle"
                    ? queryFrom === "circles" ? "返回圈子" : "返回发布内容"
                    : "申请创建长期圈子"}
                </button> : null}
              />

              <div className="flex items-center justify-between gap-3 accent-card p-2">
                <Link
                  href="/creator-center?tab=drafts"
                  onClick={() => {
                    if (canSaveDraft()) saveCurrentDraft({ silent: true });
                  }}
                  className="chip-a min-h-11 shrink-0 border border-border/40 bg-card/70"
                >
                  草稿箱
                </Link>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11 rounded-[10px] text-xs font-semibold"
                  onClick={() => setPreviewOpen(true)}
                >
                  <Eye className="size-4" />预览
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="min-h-11 rounded-[10px] text-xs font-semibold"
                  disabled={!canSaveDraft()}
                  onClick={() => saveCurrentDraft()}
                >
                  保存草稿
                </Button>
              </div>

              {renderTypeFields()}

              {activeType !== "create-circle" ? (
                <MediaUploader
                  value={mediaAssets}
                  onChange={setMediaAssets}
                  ownerId={getCurrentUserId()}
                  purpose="post"
                  maxFiles={9}
                  showCoverSelection
                  label="添加图片（最多 9 张，第一张作为首图，建议实拍）"
                />
              ) : null}

              <button
                type="button"
                aria-expanded={detailsOpen}
                aria-controls="mock-publishing-settings"
                className="tap-feedback flex min-h-12 items-center justify-between gap-3 accent-card px-4 text-left"
                onClick={() => setDetailsOpen((value) => !value)}
              >
                <span className="min-w-0">
                  <strong className="block text-sm">{activeType === "create-circle" ? "圈子补充信息" : "发布设置"}</strong>
                  <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
                    {activeType === "create-circle" ? "标签与其他可选信息" : settingsSummary}
                  </span>
                </span>
                {detailsOpen ? <ChevronUp className="size-4 shrink-0 text-primary" /> : <ChevronDown className="size-4 shrink-0 text-muted-foreground" />}
              </button>

              {detailsOpen ? (
                <section id="mock-publishing-settings" className="grid gap-4">
                  <div className="accent-card grid gap-5 p-4">
                  {expirableTypes.includes(activeType) ? (
                    <SelectField label="有效期" value={form.expiresIn} options={expiryOptions} onChange={(value) => update("expiresIn", value)} />
                  ) : null}
                  {renderTagHelper()}
                  {anonymousPublic && activeType !== "create-circle" && activeType !== "treehole" ? (
                    <button type="button" className="tap-feedback flex items-center justify-between rounded-[16px] border border-border/45 bg-secondary/35 p-3.5 text-left shadow-sm" onClick={() => update("anonymous", !form.anonymous)}>
                      <span className="flex items-center gap-3 text-sm font-bold"><ShieldCheck className="size-4 text-primary" />匿名发布</span>
                      <PublishSwitch checked={form.anonymous} />
                    </button>
                  ) : null}
                  {activeType === "lost" ? <p className="text-xs text-muted-foreground">匿名只影响公开展示，仍可通过站内私信联系。</p> : null}
                  </div>
                  {activeType !== "create-circle" ? (
                    <PublishingOptionsPanel
                      type={activeType}
                      visibility={form.access}
                      commentPermission={form.commentPermission}
                      contentDisclosure={form.contentDisclosure}
                      sourceNote={form.sourceNote}
                      locationLabel={form.locationLabel}
                      scheduledAt={form.scheduledAt}
                      contacts={mockContacts}
                      coauthorAccountIds={form.coauthorAccountIds}
                      showLocationField={activeType !== "errand" && activeType !== "buddy"}
                      aiDisclosureVisible={aiDisclosurePublic}
                      onVisibilityChange={(value) => update("access", value)}
                      onCommentPermissionChange={(value) =>
                        update("commentPermission", value)
                      }
                      onContentDisclosureChange={(value) =>
                        update("contentDisclosure", value)
                      }
                      onSourceNoteChange={(value) => update("sourceNote", value)}
                      onLocationLabelChange={(value) => update("locationLabel", value)}
                      onScheduledAtChange={(value) => update("scheduledAt", value)}
                      onCoauthorsChange={(value) =>
                        update("coauthorAccountIds", value)
                      }
                    />
                  ) : null}
                </section>
              ) : null}

              <div className="accent-card p-3.5 text-xs leading-5 text-muted-foreground">
                发布后会显示在{activeType === "circle" && selectedCircle ? `「${selectedCircle.name}」` : PUBLISH_DEFINITIONS[activeType].destinationName}，并同步到你的个人主页；违规内容可能被下架。
              </div>

              {!canPublish() ? <p className="hidden text-xs font-semibold text-muted-foreground sm:block">还需补充：{[...missingFields(), ...publishingMissingFields].join("、")}</p> : <p className="hidden text-xs font-bold text-primary sm:block">信息已完整，可以发布。</p>}

              {draftNotice ? <p role="status" className="hidden rounded-[14px] bg-primary/10 p-3 text-sm font-semibold text-primary sm:block">{draftNotice}</p> : null}
              {error ? <p className="accent-card border border-destructive/30 bg-destructive/8 p-3.5 text-sm font-bold text-destructive">{error}</p> : null}
            </>
          ) : null}

          {publishPhase === "success" ? renderSuccess() : null}
        </form>

        {publishPhase === "editing" ? (
          <MobileStickyAction
            message={
              error
                ? error
                : draftNotice ? draftNotice : !canPublish()
                  ? [...missingFields(), ...publishingMissingFields].length
                    ? `还需补充：${[
                        ...missingFields(),
                        ...publishingMissingFields,
                      ].join("、")}`
                    : circleValidation?.message || "请检查发布信息"
                  : draftNotice || "信息已完整，可以发布"
            }
            tone={error ? "error" : canPublish() ? (draftNotice ? "success" : "ready") : "neutral"}
          >
            <Button
              type="submit"
              form="publish-form"
              disabled={!canPublish()}
              className="min-h-11 min-w-[112px] rounded-[13px]"
            >
              {activeType === "lost"
                ? form.lostKind === "lost"
                  ? "发布失物信息"
                  : "发布拾物信息"
                : "发布"}
            </Button>
          </MobileStickyAction>
        ) : null}

        <PublishPreviewSheet
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          authorName={state.profile.nickname}
          title={form.title || form.name}
          body={form.body}
          disclosure={form.contentDisclosure}
          sourceNote={form.sourceNote}
          locationLabel={activeType === "errand" || activeType === "buddy"
            ? [form.campusPlaceLabel, form.location].filter(Boolean).join(" · ")
            : form.locationLabel}
          visibilityLabel={form.access === "public" ? "公开" : form.access === "followers" ? "关注者可见" : "仅自己可见"}
          scheduledLabel={form.scheduledAt ? `${form.scheduledAt.replace("T", " ")}（北京时间）` : undefined}
          media={mediaAssets.length ? (
            <div className="grid grid-cols-3 gap-1.5 overflow-hidden rounded-[15px]">
              {mediaAssets.slice(0, 6).map((asset, index) => (
                <div key={asset.id} className="relative aspect-square overflow-hidden bg-secondary">
                  <MediaImage assetId={asset.id} alt={`预览图片 ${index + 1}`} className="size-full" />
                  {index === 0 ? <span className="absolute left-1 top-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">封面</span> : null}
                </div>
              ))}
            </div>
          ) : undefined}
        />

        <MockSheet
          open={typeSheetOpen}
          title="选择发布类型"
          description="先选去向，再只填写这类内容真正需要的信息。"
          onClose={() => setTypeSheetOpen(false)}
        >
          <div className="grid gap-5">
            {PUBLISH_GROUP_ORDER.map((group) => {
              const types = publicPublishTypes.filter((type) => PUBLISH_DEFINITIONS[type].group === group);
              if (!types.length) return null;
              return (
                <section key={group} className="grid gap-2">
                  <p className="text-xs font-bold text-muted-foreground">{group}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {types.map((type) => (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={activeType === type}
                        className={cn(
                          "tap-feedback min-h-12 rounded-[15px] border px-3 text-sm font-bold",
                          activeType === type ? "border-primary bg-primary/10 text-primary" : "border-border/70 bg-card text-foreground/75",
                        )}
                        onClick={() => selectPublishType(type)}
                      >
                        {PUBLISH_DEFINITIONS[type].label}
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </MockSheet>
      </div>
    </MobileShell>
  );
}

function buildExpiresAt(value: string) {
  const now = new Date();
  if (value === "2 小时") return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  if (value === "5 小时") return new Date(now.getTime() + 5 * 60 * 60 * 1000).toISOString();
  if (value === "今天内") {
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return end.toISOString();
  }
  if (value === "30 天") return new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
}

function buildInitialStatus(type: CircleFeatureType, form: PublishForm) {
  if (type === "errand") return "待接单";
  if (type === "lost") return form.lostKind === "lost" ? "寻找中" : "待认领";
  return "active";
}

function buildSummaryMeta(type: CircleFeatureType, form: PublishForm) {
  if (type === "market") return `${form.price || "价格面议"} · ${form.condition} · ${form.location || "校内自提"}`;
  if (type === "errand") return `${form.price || "无偿互助"} · ${form.urgency || "今天"} · ${form.campusPlaceLabel || "地点待定"}`;
  if (type === "skills") return `${form.price || "方式可聊"} · ${form.availableTime || "时间可约"}`;
  if (type === "buddy") return `${form.start || "时间待定"} · ${form.campusPlaceLabel || "地点待定"} · ${form.people || 2}人局`;
  if (type === "lost") return `${form.lostKind === "lost" ? "我丢了" : "我捡到"} · ${buildInitialStatus(type, form)} · ${form.location || "地点待补充"}`;
  return `匿名 · ${form.category}`;
}

function buildFunctionData(type: CircleFeatureType, form: PublishForm, expiresAt: string) {
  if (type === "market") {
    return {
      price: form.price,
      originalPrice: form.originalPrice,
      condition: form.condition,
      category: form.category,
      location: form.location,
    };
  }

  if (type === "errand") {
    return {
      helpType: form.category,
      category: form.category,
      taskType: form.category,
      reward: form.price,
      rewardMode: form.preference || (form.price ? "note" : "free"),
      location: form.campusPlaceLabel,
      campusPlaceId: form.campusPlaceId,
      locationNote: form.location,
      deadline: expiresAt,
      expiresAt,
      urgency: form.urgency,
      status: "待接单",
    };
  }

  if (type === "skills") {
    return {
      serviceType: form.category,
      serviceMode: form.serviceMode,
      price: form.price,
      availableTime: form.availableTime,
    };
  }

  if (type === "buddy") {
    return {
      buddyType: form.category,
      category: form.category,
      time: form.start,
      startsAt: shanghaiLocalInputToIso(form.start) ?? form.start,
      endsAt: form.end ? shanghaiLocalInputToIso(form.end) ?? form.end : "",
      location: form.campusPlaceLabel,
      campusPlaceId: form.campusPlaceId,
      locationNote: form.location,
      targetPeople: Number(form.people) || 2,
      currentPeople: 1,
      budget: form.price,
      preference: "",
    };
  }

  if (type === "lost") {
    return {
      kind: form.lostKind,
      itemName: form.title,
      itemType: form.category,
      location: form.location,
      happenedAt: form.lostTime,
      contactHint: "站内私信联系",
      status: form.lostKind === "lost" ? "寻找中" : "待认领",
    };
  }

  return {
    mood: form.category,
    anonymous: true,
  };
}
