"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Plus,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

import { appBootstrapQueryKey } from "@/hooks/use-app-bootstrap";
import { useMockStore } from "@/hooks/use-mock-store";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { AppBootstrapViewModel } from "@/lib/app-bootstrap";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { MediaAsset } from "@/lib/media-types";
import {
  CAMPUS_LOCATION_OPTIONS,
  EMPTY_CAMPUS_ADDRESS,
  EMPTY_SOCIAL_ACCOUNTS,
  PROFILE_FIELD_LABELS,
  normalizeProfileFieldVisibility,
  type CampusAddress,
  type PrivateProfileDetails,
  type ProfileFieldKey,
  type ProfileFieldVisibility,
  type ProfileVisibilityMap,
  type SocialAccounts,
} from "@/lib/profile";
import {
  compressImageForUpload,
  uploadServerImage,
  type UploadedServerMedia,
} from "@/lib/server-media-client";
import { cn } from "@/lib/utils";

import { AvatarCropDialog } from "@/components/avatar-crop-dialog";
import { MediaUploader } from "@/components/media-uploader";
import { MobileStickyAction } from "@/components/mobile-sticky-action";
import {
  EditorChoiceGroup,
  EditorField,
} from "@/components/mobile-editor";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { usePlatformRuntime } from "@/components/platform-runtime-provider";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { Button } from "@/components/ui/button";
import { CampusDateField } from "@/components/ui/campus-date-field";
import { Input } from "@/components/ui/input";
import { CustomSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type ServerProfile = {
  userId: string;
  handle: string;
  nickname: string;
  bio: string;
  college: string;
  year: string;
  major: string | null;
  studyStage: "undergraduate" | "graduate" | "other" | "unspecified";
  gender: "male" | "female" | "other" | "unspecified";
  hometown: string | null;
  birthDate: string | null;
  mbti: string | null;
  interests: string[];
  currentRegion: string | null;
  campusLocation: string | null;
  languages: string[];
  canHelp: string[];
  currentStatus: string | null;
  socialGoal: string | null;
  fieldVisibility: ProfileVisibilityMap;
  avatarMediaId: string | null;
  avatarUrl: string | null;
  coverMediaId: string | null;
  avatar: UploadedServerMedia | null;
  cover: UploadedServerMedia | null;
};

type ProfileForm = {
  handle: string;
  nickname: string;
  bio: string;
  college: string;
  year: string;
  major: string;
  studyStage: ServerProfile["studyStage"];
  gender: ServerProfile["gender"];
  hometown: string;
  birthDate: string;
  mbti: string;
  interests: string;
  currentRegion: string;
  campusLocation: string;
  languages: string;
  canHelp: string;
  currentStatus: string;
  socialGoal: string;
};

const SENSITIVE_PUBLIC_FIELDS = new Set<ProfileFieldKey>([
  "campusAddress",
  "douyin",
  "wechat",
  "qq",
]);

const VISIBILITY_OPTIONS: Array<{
  value: ProfileFieldVisibility;
  label: string;
  accessibleLabel: string;
  description: string;
  icon: typeof Eye;
}> = [
  {
    value: "public",
    label: "所有人可见",
    accessibleLabel: "公开",
    description: "任何访问你主页的人都能看到",
    icon: Eye,
  },
  {
    value: "followers",
    label: "关注者可见",
    accessibleLabel: "关注者可见",
    description: "仅已经关注你的同学可以看到",
    icon: Users,
  },
  {
    value: "private",
    label: "仅自己可见",
    accessibleLabel: "仅自己",
    description: "不会出现在公开主页和搜索结果中",
    icon: EyeOff,
  },
];

function splitTags(value: string) {
  return value
    .split(/[，,、#\s]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function profileFormFromServer(source: ServerProfile): ProfileForm {
  return {
    handle: source.handle,
    nickname: source.nickname,
    bio: source.bio,
    college: source.college,
    year: source.year,
    major: source.major ?? "",
    studyStage: source.studyStage,
    gender: source.gender,
    hometown: source.hometown ?? "",
    birthDate: source.birthDate ?? "",
    mbti: source.mbti ?? "",
    interests: source.interests.join("，"),
    currentRegion: source.currentRegion ?? "",
    campusLocation: source.campusLocation ?? "",
    languages: source.languages.join("，"),
    canHelp: source.canHelp.join("，"),
    currentStatus: source.currentStatus ?? "",
    socialGoal: source.socialGoal ?? "",
  };
}

export function ProfileSettingsClient() {
  const platformRuntime = usePlatformRuntime();
  const router = useRouter();
  const backend = useDatabaseBackend();
  const queryClient = useQueryClient();
  const pendingUploadIds = useRef(new Set<string>());
  const { state, updateProfile, updatePrivateProfile, registerMediaAssets } =
    useMockStore();

  const query = useQuery({
    queryKey: ["me", "profile"],
    queryFn: () => apiRequest<ServerProfile>("/api/me/profile"),
    enabled: backend,
  });
  const privateQuery = useQuery({
    queryKey: ["me", "profile", "private"],
    queryFn: () =>
      apiRequest<PrivateProfileDetails>("/api/me/profile/private"),
    enabled: backend,
  });
  const source = query.data;

  const [form, setForm] = useState<ProfileForm>({
    handle: state.profile.handle.replace(/^@/, ""),
    nickname: state.profile.nickname,
    bio: state.profile.bio,
    college: state.profile.college,
    year: state.profile.year,
    major: state.profile.major ?? "",
    studyStage: state.profile.studyStage ?? "unspecified",
    gender:
      state.profile.gender === "男"
        ? "male"
        : state.profile.gender === "女"
          ? "female"
          : state.profile.gender === "其他"
            ? "other"
            : "unspecified",
    hometown: state.profile.hometown ?? "",
    birthDate: state.profile.birthDate ?? "",
    mbti: state.profile.mbti ?? "",
    interests: (state.profile.campusInterests ?? state.profile.hobbies ?? []).join(
      "，",
    ),
    currentRegion: state.profile.currentRegion ?? "",
    campusLocation: state.profile.campusLocation ?? "",
    languages: (state.profile.languages ?? []).join("，"),
    canHelp: (state.profile.canHelp ?? []).join("，"),
    currentStatus: state.profile.currentStatus ?? "",
    socialGoal: state.profile.socialGoal ?? "",
  });
  const [campusAddress, setCampusAddress] = useState<CampusAddress>(() => ({
    ...EMPTY_CAMPUS_ADDRESS,
    ...state.privateProfile.campusAddress,
  }));
  const [socialAccounts, setSocialAccounts] = useState<SocialAccounts>(() => ({
    ...EMPTY_SOCIAL_ACCOUNTS,
    ...state.privateProfile.socialAccounts,
  }));
  const [fieldVisibility, setFieldVisibility] = useState<ProfileVisibilityMap>(
    () =>
      normalizeProfileFieldVisibility(
        state.profile.privacySettings as unknown as Record<string, unknown>,
      ),
  );
  const [visibilityField, setVisibilityField] =
    useState<ProfileFieldKey | null>(null);
  const [publicWarningField, setPublicWarningField] =
    useState<ProfileFieldKey | null>(null);
  const [avatar, setAvatar] = useState<UploadedServerMedia | null>(null);
  const [cover, setCover] = useState<UploadedServerMedia | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const avatarPreviewUrlRef = useRef<string | null>(null);
  const [avatarAssets, setAvatarAssets] = useState<MediaAsset[]>(() =>
    state.profile.avatarMediaId && state.mediaAssets[state.profile.avatarMediaId]
      ? [state.mediaAssets[state.profile.avatarMediaId]]
      : [],
  );
  const [coverAssets, setCoverAssets] = useState<MediaAsset[]>(() =>
    state.profile.coverMediaId && state.mediaAssets[state.profile.coverMediaId]
      ? [state.mediaAssets[state.profile.coverMediaId]]
      : [],
  );
  const [uploading, setUploading] = useState<"avatar" | "cover" | null>(null);
  const [cropTarget, setCropTarget] = useState<
    { file: File; kind: "avatar" | "cover" } | null
  >(null);
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"info" | "success" | "error">(
    "info",
  );
  const [discardOpen, setDiscardOpen] = useState(false);
  const [discardIntent, setDiscardIntent] = useState<
    "settings" | "history"
  >("settings");
  const [savedSnapshot, setSavedSnapshot] = useState("");

  const currentSnapshot = JSON.stringify({
    form,
    campusAddress,
    socialAccounts,
    fieldVisibility,
    avatar: backend ? (avatar?.id ?? null) : (avatarAssets[0]?.id ?? null),
    cover: backend ? (cover?.id ?? null) : (coverAssets[0]?.id ?? null),
  });
  const dirty = Boolean(savedSnapshot && savedSnapshot !== currentSnapshot);
  const hasPendingChanges = dirty || Boolean(uploading);

  function showNotice(
    message: string,
    tone: "info" | "success" | "error" = "info",
  ) {
    setNotice(message);
    setNoticeTone(tone);
  }

  const { discardAndNavigate, discardAndGoBack } = useUnsavedChangesGuard({
    active: hasPendingChanges,
    onHistoryBack: () => {
      setDiscardIntent("history");
      setDiscardOpen(true);
    },
  });

  const completionValues = [
    form.nickname,
    form.handle,
    form.bio,
    form.college,
    form.year,
    form.major,
    form.studyStage === "unspecified" ? "" : form.studyStage,
    form.currentRegion,
    form.hometown,
    form.mbti,
    form.interests,
    form.languages,
    form.currentStatus,
    form.socialGoal,
    campusAddress.dormitoryOrBuilding,
    socialAccounts.douyin || socialAccounts.wechat || socialAccounts.qq,
  ];
  const completionPercent = Math.round(
    (completionValues.filter((value) => value.trim()).length /
      completionValues.length) *
      100,
  );

  useEffect(() => {
    if (!source || (backend && !privateQuery.data)) return;
    const nextForm = profileFormFromServer(source);
    const nextCampusAddress = {
      ...EMPTY_CAMPUS_ADDRESS,
      ...(privateQuery.data?.campusAddress ?? EMPTY_CAMPUS_ADDRESS),
    };
    const nextSocialAccounts = {
      ...EMPTY_SOCIAL_ACCOUNTS,
      ...(privateQuery.data?.socialAccounts ?? EMPTY_SOCIAL_ACCOUNTS),
    };
    setForm(nextForm);
    setCampusAddress(nextCampusAddress);
    setSocialAccounts(nextSocialAccounts);
    setFieldVisibility(source.fieldVisibility);
    setAvatar(source.avatar);
    setCover(source.cover);
    setSavedSnapshot(
      JSON.stringify({
        form: nextForm,
        campusAddress: nextCampusAddress,
        socialAccounts: nextSocialAccounts,
        fieldVisibility: source.fieldVisibility,
        avatar: source.avatar?.id ?? null,
        cover: source.cover?.id ?? null,
      }),
    );
  }, [backend, privateQuery.data, source]);

  useEffect(() => {
    if (!backend && !savedSnapshot) setSavedSnapshot(currentSnapshot);
  }, [backend, currentSnapshot, savedSnapshot]);

  useEffect(
    () => () => {
      if (avatarPreviewUrlRef.current) {
        URL.revokeObjectURL(avatarPreviewUrlRef.current);
        avatarPreviewUrlRef.current = null;
      }
      for (const mediaId of pendingUploadIds.current) {
        void apiRequest("/api/media/delete", {
          method: "POST",
          body: JSON.stringify({ mediaId }),
        }).catch(() => undefined);
      }
    },
    [],
  );

  function replaceAvatarPreview(file: File) {
    if (avatarPreviewUrlRef.current) {
      URL.revokeObjectURL(avatarPreviewUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    avatarPreviewUrlRef.current = nextUrl;
    setAvatarPreviewUrl(nextUrl);
  }

  function clearAvatarPreview() {
    if (avatarPreviewUrlRef.current) {
      URL.revokeObjectURL(avatarPreviewUrlRef.current);
      avatarPreviewUrlRef.current = null;
    }
    setAvatarPreviewUrl(null);
  }

  async function invalidateCurrentUserProjections(userId: string) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["me", userId] }),
      queryClient.invalidateQueries({ queryKey: ["me", "posts"] }),
      queryClient.invalidateQueries({ queryKey: ["profile", userId] }),
      queryClient.invalidateQueries({ queryKey: ["feed"] }),
      queryClient.invalidateQueries({ queryKey: ["post"] }),
      queryClient.invalidateQueries({ queryKey: ["conversations"] }),
      queryClient.invalidateQueries({ queryKey: ["network", "contacts"] }),
      queryClient.invalidateQueries({ queryKey: ["search"] }),
      queryClient.invalidateQueries({ queryKey: ["workflow"] }),
      queryClient.invalidateQueries({ queryKey: ["workflow-tasks"] }),
      queryClient.invalidateQueries({ queryKey: ["tasks"] }),
    ]);
  }

  const mutation = useMutation({
    mutationFn: async ({
      profile,
      privateProfile,
    }: {
      profile: Record<string, unknown>;
      privateProfile: {
        campusAddress: CampusAddress;
        socialAccounts: SocialAccounts;
      };
      avatarChanged: boolean;
    }) => {
      const [data, privateData] = await Promise.all([
        apiRequest<ServerProfile>("/api/me/profile", {
          method: "PATCH",
          body: JSON.stringify(profile),
        }),
        apiRequest<PrivateProfileDetails>("/api/me/profile/private", {
          method: "PATCH",
          body: JSON.stringify(privateProfile),
        }),
      ]);
      return { data, privateData };
    },
    onSuccess: async ({ data, privateData }, variables) => {
      pendingUploadIds.current.clear();
      const nextForm = profileFormFromServer(data);
      setForm(nextForm);
      setCampusAddress(privateData.campusAddress);
      setSocialAccounts(privateData.socialAccounts);
      setFieldVisibility(data.fieldVisibility);
      setAvatar(data.avatar);
      setCover(data.cover);
      clearAvatarPreview();
      queryClient.setQueryData(["me", "profile"], data);
      queryClient.setQueryData(["me", "profile", "private"], privateData);
      queryClient.setQueryData<AppBootstrapViewModel>(
        appBootstrapQueryKey,
        (current) =>
          current?.viewer
            ? {
                ...current,
                viewer: {
                  ...current.viewer,
                  handle: data.handle,
                  nickname: data.nickname,
                  initials: data.nickname.slice(0, 1),
                  avatarMediaId: data.avatarMediaId,
                  avatarUrl: data.avatarUrl,
                },
              }
            : current,
      );
      await invalidateCurrentUserProjections(data.userId);
      setSavedSnapshot(
        JSON.stringify({
          form: nextForm,
          campusAddress: privateData.campusAddress,
          socialAccounts: privateData.socialAccounts,
          fieldVisibility: data.fieldVisibility,
          avatar: data.avatar?.id ?? null,
          cover: data.cover?.id ?? null,
        }),
      );
      showNotice(
        variables.avatarChanged
          ? "头像已更新，并同步到当前账号的展示位置。"
          : "资料已保存。",
        "success",
      );
    },
    onError: (error) =>
      showNotice(
        error instanceof ApiClientError
          ? error.message
          : "资料保存失败，请重试。",
        "error",
      ),
  });

  async function upload(file: File, purpose: "avatar" | "cover") {
    if (platformRuntime.readOnly) {
      showNotice(platformRuntime.writeDisabledReason, "error");
      return;
    }
    if (purpose === "avatar") replaceAvatarPreview(file);
    setUploading(purpose);
    showNotice(
      purpose === "avatar"
        ? "头像上传并安全检查中…"
        : "封面上传并安全检查中…",
    );
    try {
      const uploaded = await uploadServerImage(await compressImageForUpload(file), purpose);
      const previous = purpose === "avatar" ? avatar : cover;
      const persistedId =
        purpose === "avatar" ? source?.avatarMediaId : source?.coverMediaId;
      if (
        previous?.id &&
        previous.id !== persistedId &&
        pendingUploadIds.current.has(previous.id)
      ) {
        pendingUploadIds.current.delete(previous.id);
        void apiRequest("/api/media/delete", {
          method: "POST",
          body: JSON.stringify({ mediaId: previous.id }),
        }).catch(() => undefined);
      }
      pendingUploadIds.current.add(uploaded.id);
      if (purpose === "avatar") {
        setAvatar(uploaded);
        showNotice("头像已上传，保存后生效。");
      } else {
        setCover(uploaded);
        showNotice("封面已上传，保存后生效。");
      }
    } catch (error) {
      if (purpose === "avatar") clearAvatarPreview();
      showNotice(
        error instanceof Error ? error.message : "图片上传失败。",
        "error",
      );
    } finally {
      setUploading(null);
    }
  }

  function chooseVisibility(value: ProfileFieldVisibility) {
    if (!visibilityField) return;
    if (
      value === "public" &&
      fieldVisibility[visibilityField] !== "public" &&
      SENSITIVE_PUBLIC_FIELDS.has(visibilityField)
    ) {
      setVisibilityField(null);
      setPublicWarningField(visibilityField);
      return;
    }
    setFieldVisibility((current) => ({
      ...current,
      [visibilityField]: value,
    }));
    setVisibilityField(null);
  }

  function save() {
    if (backend && platformRuntime.readOnly) {
      showNotice(platformRuntime.writeDisabledReason, "error");
      return;
    }
    if (!form.nickname.trim()) {
      showNotice("昵称不能为空。", "error");
      return;
    }
    if (!/^[a-z0-9][a-z0-9_-]{2,23}$/.test(form.handle.trim().toLowerCase())) {
      showNotice(
        "用户名需为 3–24 位小写字母、数字、下划线或连字符。",
        "error",
      );
      return;
    }
    if (socialAccounts.qq && !/^\d{5,12}$/.test(socialAccounts.qq)) {
      showNotice("QQ 号需为 5–12 位数字。", "error");
      return;
    }

    const normalizedProfile = {
      ...form,
      handle: form.handle.trim().toLowerCase(),
      nickname: form.nickname.trim(),
      major: form.major || null,
      birthDate: form.birthDate || null,
      hometown: form.hometown || null,
      currentRegion: form.currentRegion || null,
      campusLocation: form.campusLocation || null,
      mbti: form.mbti || null,
      currentStatus: form.currentStatus || null,
      socialGoal: form.socialGoal || null,
      interests: splitTags(form.interests),
      languages: splitTags(form.languages),
      canHelp: splitTags(form.canHelp),
      fieldVisibility,
    };

    if (backend) {
      mutation.mutate({
        profile: {
          ...normalizedProfile,
          avatarMediaId: avatar?.id ?? null,
          coverMediaId: cover?.id ?? null,
        },
        privateProfile: { campusAddress, socialAccounts },
        avatarChanged: avatar?.id !== source?.avatarMediaId,
      });
      return;
    }

    const avatarChanged = avatarAssets[0]?.id !== state.profile.avatarMediaId;
    registerMediaAssets([...avatarAssets, ...coverAssets]);
    updateProfile({
      handle: `@${normalizedProfile.handle}`,
      nickname: normalizedProfile.nickname,
      name: normalizedProfile.nickname,
      initials: normalizedProfile.nickname.slice(0, 1),
      bio: form.bio.trim(),
      college: form.college.trim(),
      year: form.year.trim(),
      major: form.major || undefined,
      studyStage: form.studyStage,
      birthDate: form.birthDate || undefined,
      gender:
        form.gender === "male"
          ? "男"
          : form.gender === "female"
            ? "女"
            : form.gender === "other"
              ? "其他"
              : undefined,
      hometown: form.hometown || undefined,
      currentRegion: form.currentRegion || undefined,
      campusLocation: form.campusLocation || undefined,
      mbti: form.mbti || undefined,
      campusInterests: splitTags(form.interests),
      languages: splitTags(form.languages),
      socialGoal: form.socialGoal || undefined,
      canHelp: splitTags(form.canHelp),
      currentStatus: form.currentStatus || undefined,
      avatarMediaId: avatarAssets[0]?.id,
      coverMediaId: coverAssets[0]?.id,
      privacySettings: {
        ...state.profile.privacySettings,
        fieldVisibility,
      },
    });
    updatePrivateProfile({
      address: state.privateProfile.address,
      campusAddress,
      socialAccounts,
    });
    setSavedSnapshot(currentSnapshot);
    showNotice(
      avatarChanged
        ? "头像已更新，并同步到当前浏览器的展示位置。"
        : "资料已保存。",
      "success",
    );
  }

  if (backend && (query.isLoading || privateQuery.isLoading)) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoaderCircle className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  const activeVisibility = visibilityField
    ? fieldVisibility[visibilityField]
    : "private";

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[520px] px-4 pb-28 pt-3">
      <header className="sticky top-0 z-20 -mx-4 flex min-h-16 items-center gap-2 border-b border-border/45 bg-background/94 px-4 py-2 backdrop-blur-lg">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="返回设置"
          className="rounded-[12px]"
          onClick={() => {
            if (hasPendingChanges) {
              setDiscardIntent("settings");
              setDiscardOpen(true);
              return;
            }
            router.push("/settings");
          }}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold">编辑个人资料</h1>
          <p className="hidden truncate text-xs text-muted-foreground sm:block">
            {dirty ? "有修改尚未保存" : "按你的节奏逐步完善"}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="hidden min-h-11 shrink-0 rounded-[12px] px-3 sm:inline-flex"
          disabled={
            (backend && platformRuntime.readOnly) ||
            mutation.isPending ||
            Boolean(uploading) ||
            !dirty
          }
          title={
            backend && platformRuntime.readOnly
              ? platformRuntime.writeDisabledReason
              : undefined
          }
          onClick={save}
        >
          {mutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Check className="size-4" />
          )}
          {backend && platformRuntime.readOnly
            ? "仅可查看"
            : mutation.isPending
              ? "保存中"
              : dirty
                ? "保存资料"
                : "已保存"}
        </Button>
      </header>

      {notice ? (
        <p
          role={noticeTone === "error" ? "alert" : "status"}
          className={cn(
            "mt-3 rounded-[12px] p-2.5 text-sm",
            noticeTone === "error"
              ? "bg-destructive/10 text-destructive"
              : noticeTone === "success"
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "bg-primary/10 text-primary",
          )}
        >
          {notice}
        </p>
      ) : null}

      <section className="theme-card mt-4 rounded-[22px] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">资料完整度</p>
            <p className="mt-1 text-xs text-muted-foreground">
              只填写愿意分享的内容，之后也能随时修改
            </p>
          </div>
          <strong className="text-xl text-primary">{completionPercent}%</strong>
        </div>
        <div
          className="mt-3 h-2 overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-label="资料完整度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={completionPercent}
        >
          <div
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${completionPercent}%` }}
          />
        </div>
      </section>

      <section className="mt-4 grid gap-3">
        <h2 className="px-1 text-sm font-semibold text-primary">头像与封面</h2>
        <div className="theme-card grid gap-4 rounded-[22px] p-4">
          {backend ? (
            <>
              <label className="relative block cursor-pointer overflow-hidden rounded-[18px] bg-secondary/45">
                <span className="flex aspect-[16/6] items-center justify-center text-sm text-muted-foreground">
                  {cover?.publicUrl ? (
                    <img
                      src={cover.publicUrl}
                      alt="主页封面预览"
                      className="size-full object-cover"
                    />
                  ) : (
                    "添加主页封面"
                  )}
                </span>
                <input
                  className="absolute inset-0 cursor-pointer opacity-0"
                  type="file"
                  aria-label="更换主页封面"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.currentTarget.value = "";
                    if (file) setCropTarget({ file, kind: "cover" });
                  }}
                />
              </label>
              <label
                className="relative flex min-h-16 cursor-pointer items-center gap-3 rounded-[16px] bg-secondary/35 p-3"
                aria-busy={uploading === "avatar"}
              >
                <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[18px] bg-primary text-xl font-bold text-primary-foreground">
                  {avatarPreviewUrl || avatar?.publicUrl ? (
                    <img
                      src={avatarPreviewUrl ?? avatar?.publicUrl ?? undefined}
                      alt="头像预览"
                      className="size-full object-cover"
                    />
                  ) : (
                    form.nickname.slice(0, 1)
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">更换头像</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {uploading === "avatar"
                      ? "上传并安全检查中"
                      : avatarPreviewUrl && avatar
                        ? "头像已上传，保存后生效"
                        : "保存后会同步到动态、评论和消息"}
                  </span>
                </span>
                {uploading === "avatar" ? (
                  <LoaderCircle className="size-5 animate-spin" />
                ) : (
                  <Camera className="size-5" />
                )}
                <input
                  className="absolute size-px opacity-0"
                  type="file"
                  aria-label="更换头像"
                  disabled={Boolean(uploading)}
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.currentTarget.value = "";
                    if (file) setCropTarget({ file, kind: "avatar" });
                  }}
                />
              </label>
            </>
          ) : (
            <>
              <MediaUploader
                value={coverAssets}
                onChange={setCoverAssets}
                ownerId={state.profile.id}
                purpose="cover"
                maxFiles={1}
                label="选择主页封面"
              />
              <MediaUploader
                value={avatarAssets}
                onChange={setAvatarAssets}
                ownerId={state.profile.id}
                purpose="avatar"
                maxFiles={1}
                label="选择头像图片"
              />
            </>
          )}
          <div className="flex min-h-11 items-center justify-between gap-3 rounded-[14px] bg-secondary/35 px-3">
            <span className="text-sm font-semibold">主页封面展示范围</span>
            <VisibilityButton
              field="cover"
              value={fieldVisibility.cover}
              onOpen={() => setVisibilityField("cover")}
            />
          </div>
        </div>
      </section>

      {cropTarget ? (
        <AvatarCropDialog
          file={cropTarget.file}
          aspect={cropTarget.kind === "avatar" ? 1 : 16 / 6}
          title={cropTarget.kind === "avatar" ? "调整头像" : "调整主页封面"}
          description={
            cropTarget.kind === "avatar"
              ? "拖动图片选择要展示的部分，滑动缩放。头像会按正方形显示在动态、评论和消息里。"
              : "拖动图片选择主页顶部要展示的范围，滑动缩放。封面按 16:6 显示。"
          }
          onCancel={() => setCropTarget(null)}
          onConfirm={(cropped) => {
            const kind = cropTarget.kind;
            setCropTarget(null);
            void upload(cropped, kind);
          }}
        />
      ) : null}

      <ProfileAccordionSection
        title="最关键的几项"
        description="性别和年龄会直接显示在主页卡片上，先填这两项就够了"
        defaultOpen
      >
        <VisibilityField
          label="性别"
          field="gender"
          visibility={fieldVisibility.gender}
          onOpen={setVisibilityField}
        >
          <EditorChoiceGroup
            ariaLabel="性别"
            value={form.gender}
            columns={4}
            options={[
              { value: "unspecified", label: "不填写" },
              { value: "male", label: "男" },
              { value: "female", label: "女" },
              { value: "other", label: "其他" },
            ]}
            onChange={(gender) =>
              setForm((current) => ({ ...current, gender }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="生日"
          hint="仅按权限派生年龄，精确日期永不公开"
          field="age"
          visibility={fieldVisibility.age}
          onOpen={setVisibilityField}
        >
          <CampusDateField
            label="出生日期"
            value={form.birthDate}
            description="仅用于按你的可见性设置派生年龄，精确日期不会公开。"
            onValueChange={(value) =>
              setForm((current) => ({
                ...current,
                birthDate: value,
              }))
            }
          />
        </VisibilityField>
      </ProfileAccordionSection>

      <ProfileAccordionSection
        title="基本资料"
        description="昵称、用户名和头像固定公开"
        defaultOpen
      >
        <Field label="昵称">
          <Input
            value={form.nickname}
            maxLength={30}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                nickname: event.target.value,
              }))
            }
          />
        </Field>
        <Field label="用户名">
          <div className="flex h-11 items-center rounded-[14px] border border-input bg-background px-3">
            <span className="text-sm text-muted-foreground">@</span>
            <input
              className="min-w-0 flex-1 bg-transparent px-1 text-sm outline-none"
              value={form.handle}
              autoCapitalize="none"
              maxLength={24}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  handle: event.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9_-]/g, ""),
                }))
              }
            />
          </div>
        </Field>
        <VisibilityField
          label="个人简介"
          field="bio"
          visibility={fieldVisibility.bio}
          onOpen={setVisibilityField}
        >
          <Textarea
            aria-label="个人简介"
            className="min-h-24"
            maxLength={300}
            value={form.bio}
            onChange={(event) =>
              setForm((current) => ({ ...current, bio: event.target.value }))
            }
          />
          <span className="text-right text-xs text-muted-foreground">
            {form.bio.length}/300
          </span>
        </VisibilityField>
      </ProfileAccordionSection>

      <ProfileAccordionSection
        title="校园资料"
        description="用于主页介绍，不等同于校园身份认证"
        defaultOpen
      >
        <VisibilityField
          label="学院"
          field="college"
          visibility={fieldVisibility.college}
          onOpen={setVisibilityField}
        >
          <Input
            value={form.college}
            placeholder="选填"
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                college: event.target.value,
              }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="年级"
          field="year"
          visibility={fieldVisibility.year}
          onOpen={setVisibilityField}
        >
          <Input
            value={form.year}
            placeholder="选填"
            onChange={(event) =>
              setForm((current) => ({ ...current, year: event.target.value }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="专业"
          field="major"
          visibility={fieldVisibility.major}
          onOpen={setVisibilityField}
        >
          <Input
            value={form.major}
            placeholder="选填"
            onChange={(event) =>
              setForm((current) => ({ ...current, major: event.target.value }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="学段"
          field="studyStage"
          visibility={fieldVisibility.studyStage}
          onOpen={setVisibilityField}
        >
          <EditorChoiceGroup
            ariaLabel="学段"
            value={form.studyStage}
            columns={4}
            options={[
              { value: "unspecified", label: "不填写" },
              { value: "undergraduate", label: "本科" },
              { value: "graduate", label: "研究生" },
              { value: "other", label: "其他" },
            ]}
            onChange={(studyStage) =>
              setForm((current) => ({ ...current, studyStage }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="常用校区"
          field="campusLocation"
          visibility={fieldVisibility.campusLocation}
          onOpen={setVisibilityField}
        >
          <CustomSelect
            value={form.campusLocation}
            ariaLabel="常用校区"
            placeholder="不填写"
            options={[
              { value: "", label: "不填写" },
              ...CAMPUS_LOCATION_OPTIONS.map((option) => ({
                value: option,
                label: option,
              })),
            ]}
            onChange={(campusLocation) =>
              setForm((current) => ({ ...current, campusLocation }))
            }
          />
        </VisibilityField>
      </ProfileAccordionSection>

      <ProfileAccordionSection
        title="地区与校园地址"
        description="保留家乡、当前地区和选填的校园地址"
      >
        <VisibilityField
          label="当前地区"
          field="currentRegion"
          visibility={fieldVisibility.currentRegion}
          onOpen={setVisibilityField}
        >
          <Input
            value={form.currentRegion}
            maxLength={100}
            placeholder="例如：广东 广州"
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                currentRegion: event.target.value,
              }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="家乡"
          field="hometown"
          visibility={fieldVisibility.hometown}
          onOpen={setVisibilityField}
        >
          <Input
            value={form.hometown}
            maxLength={100}
            placeholder="例如：广东 佛山"
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                hometown: event.target.value,
              }))
            }
          />
        </VisibilityField>
        <div className="rounded-[16px] border border-primary/15 bg-primary/[0.045] p-3.5">
          <div className="flex items-start gap-2.5">
            <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-[11px] bg-primary/10 text-primary">
              <LockKeyhole className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">校园地址</p>
                <VisibilityButton
                  field="campusAddress"
                  value={fieldVisibility.campusAddress}
                  onOpen={setVisibilityField}
                />
              </div>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                不进入搜索、推荐、发布定位或后台用户列表
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-3">
            <Field label="校区">
              <CustomSelect
                value={campusAddress.campus}
                ariaLabel="校园地址所属校区"
                placeholder="不填写"
                options={[
                  { value: "", label: "不填写" },
                  ...CAMPUS_LOCATION_OPTIONS.map((option) => ({
                    value: option,
                    label: option,
                  })),
                ]}
                onChange={(campus) =>
                  setCampusAddress((current) => ({ ...current, campus }))
                }
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="宿舍区/楼栋">
                <Input
                  value={campusAddress.dormitoryOrBuilding}
                  maxLength={80}
                  placeholder="选填"
                  onChange={(event) =>
                    setCampusAddress((current) => ({
                      ...current,
                      dormitoryOrBuilding: event.target.value,
                    }))
                  }
                />
              </Field>
              <Field label="房间">
                <Input
                  value={campusAddress.room}
                  maxLength={40}
                  placeholder="选填"
                  onChange={(event) =>
                    setCampusAddress((current) => ({
                      ...current,
                      room: event.target.value,
                    }))
                  }
                />
              </Field>
            </div>
            <Field label="详细说明">
              <Input
                value={campusAddress.detail}
                maxLength={160}
                placeholder="例如取件位置或路线提示"
                onChange={(event) =>
                  setCampusAddress((current) => ({
                    ...current,
                    detail: event.target.value,
                  }))
                }
              />
            </Field>
          </div>
        </div>
      </ProfileAccordionSection>

      <ProfileAccordionSection
        title="社交账号"
        description="只保存用户名，不会纳入站内搜索"
      >
        <VisibilityField
          label="抖音号"
          field="douyin"
          visibility={fieldVisibility.douyin}
          onOpen={setVisibilityField}
        >
          <Input
            value={socialAccounts.douyin}
            maxLength={48}
            autoCapitalize="none"
            placeholder="填写抖音号"
            onChange={(event) =>
              setSocialAccounts((current) => ({
                ...current,
                douyin: event.target.value.trimStart(),
              }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="微信号"
          field="wechat"
          visibility={fieldVisibility.wechat}
          onOpen={setVisibilityField}
        >
          <Input
            value={socialAccounts.wechat}
            maxLength={48}
            autoCapitalize="none"
            placeholder="填写微信号"
            onChange={(event) =>
              setSocialAccounts((current) => ({
                ...current,
                wechat: event.target.value.trimStart(),
              }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="QQ 号"
          field="qq"
          visibility={fieldVisibility.qq}
          onOpen={setVisibilityField}
        >
          <Input
            value={socialAccounts.qq}
            inputMode="numeric"
            maxLength={12}
            placeholder="填写 QQ 号"
            onChange={(event) =>
              setSocialAccounts((current) => ({
                ...current,
                qq: event.target.value.replace(/\D/g, ""),
              }))
            }
          />
        </VisibilityField>
        <p className="rounded-[13px] bg-secondary/45 p-3 text-xs leading-5 text-muted-foreground">
          主页展示时可一键复制，并提示前往对应 App 搜索；平台不会尝试直接打开或关联外部账号。
        </p>
      </ProfileAccordionSection>

      <ProfileAccordionSection
        title="个性资料"
        description="兴趣、状态和你愿意提供的帮助（都可以留空）"
      >
        <VisibilityField
          label="MBTI"
          field="mbti"
          visibility={fieldVisibility.mbti}
          onOpen={setVisibilityField}
        >
          <Input
            value={form.mbti}
            placeholder="例如 ENFP"
            maxLength={8}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                mbti: event.target.value.toUpperCase(),
              }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="兴趣"
          hint="最多 12 项"
          field="interests"
          visibility={fieldVisibility.interests}
          onOpen={setVisibilityField}
        >
          <TagEditor
            value={form.interests}
            placeholder="添加兴趣，例如摄影"
            onChange={(interests) =>
              setForm((current) => ({ ...current, interests }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="常用语言"
          hint="最多 12 项"
          field="languages"
          visibility={fieldVisibility.languages}
          onOpen={setVisibilityField}
        >
          <TagEditor
            value={form.languages}
            placeholder="例如粤语、英语"
            onChange={(languages) =>
              setForm((current) => ({ ...current, languages }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="当前状态"
          field="currentStatus"
          visibility={fieldVisibility.currentStatus}
          onOpen={setVisibilityField}
        >
          <Input
            value={form.currentStatus}
            placeholder="例如：备考中 / 想找球友"
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                currentStatus: event.target.value,
              }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="交友目的"
          field="socialGoal"
          visibility={fieldVisibility.socialGoal}
          onOpen={setVisibilityField}
        >
          <Input
            value={form.socialGoal}
            maxLength={120}
            placeholder="例如：找饭搭子、认识同专业同学"
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                socialGoal: event.target.value,
              }))
            }
          />
        </VisibilityField>
        <VisibilityField
          label="我能提供的帮助"
          hint="最多 12 项"
          field="canHelp"
          visibility={fieldVisibility.canHelp}
          onOpen={setVisibilityField}
        >
          <TagEditor
            value={form.canHelp}
            placeholder="添加能力，例如英语口语"
            onChange={(canHelp) =>
              setForm((current) => ({ ...current, canHelp }))
            }
          />
        </VisibilityField>
      </ProfileAccordionSection>

      <section className="mt-4 rounded-[18px] border border-primary/15 bg-primary/[0.045] p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary">
            <ShieldCheck className="size-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">你掌控每一项资料的展示范围</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              拉黑关系下资料始终不可见；精确生日、校园详细地址和社交账号不会进入搜索、推荐或后台用户列表。
            </p>
          </div>
        </div>
      </section>

      <MobileStickyAction
        message={
          uploading
            ? notice || "图片上传并安全检查中…"
            : mutation.isPending
              ? "正在保存资料，请稍候…"
              : noticeTone === "error" && notice
                ? notice
                : dirty
                  ? "有修改尚未保存"
                  : noticeTone === "success" && notice
                    ? notice
                    : "所有修改已保存"
        }
        tone={
          noticeTone === "error" && notice
            ? "error"
            : !dirty && noticeTone === "success" && notice
              ? "success"
              : dirty
                ? "ready"
                : "neutral"
        }
      >
        <Button
          type="button"
          className="min-h-11 min-w-[112px] rounded-[13px]"
          disabled={
            (backend && platformRuntime.readOnly) ||
            mutation.isPending ||
            Boolean(uploading) ||
            !dirty
          }
          onClick={save}
        >
          {mutation.isPending || uploading ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Check className="size-4" />
          )}
          {mutation.isPending
            ? "保存中"
            : uploading
              ? "处理中"
              : dirty
                ? "保存资料"
                : "已保存"}
        </Button>
      </MobileStickyAction>

      <MockSheet
        open={Boolean(visibilityField)}
        title={
          visibilityField
            ? `${PROFILE_FIELD_LABELS[visibilityField]}的展示范围`
            : "展示范围"
        }
        description="之后可以随时修改；拉黑关系下始终不可见。"
        surface="solid"
        onClose={() => setVisibilityField(null)}
      >
        <div className="grid gap-2">
          {VISIBILITY_OPTIONS.map((option) => {
            const Icon = option.icon;
            const selected = activeVisibility === option.value;
            return (
              <button
                key={option.value}
                type="button"
                className={cn(
                  "flex min-h-16 w-full items-center gap-3 rounded-[16px] border px-3.5 text-left transition-colors",
                  selected
                    ? "border-primary bg-primary/8"
                    : "border-border/70 bg-background hover:bg-secondary/45",
                )}
                aria-pressed={selected}
                onClick={() => chooseVisibility(option.value)}
              >
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-[13px]",
                    selected
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-muted-foreground",
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                    {option.label}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                    {option.description}
                  </span>
                </span>
                {selected ? <Check className="size-5 text-primary" /> : null}
              </button>
            );
          })}
        </div>
      </MockSheet>

      <MockDialog
        open={Boolean(publicWarningField)}
        title="确认公开这项敏感资料？"
        description={
          publicWarningField
            ? `${PROFILE_FIELD_LABELS[publicWarningField]}公开后，任何访问你主页的人都能看到。平台仍不会将它用于搜索或推荐。`
            : undefined
        }
        variant="confirm"
        onClose={() => setPublicWarningField(null)}
        actions={
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setPublicWarningField(null)}
            >
              保持私密
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (publicWarningField) {
                  setFieldVisibility((current) => ({
                    ...current,
                    [publicWarningField]: "public",
                  }));
                }
                setPublicWarningField(null);
              }}
            >
              确认公开
            </Button>
          </>
        }
      />

      <MockDialog
        open={discardOpen}
        title="放弃未保存的修改？"
        description="返回后，本次修改不会保存。"
        variant="confirm"
        onClose={() => setDiscardOpen(false)}
        actions={
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDiscardOpen(false)}
            >
              继续编辑
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setDiscardOpen(false);
                if (discardIntent === "history") {
                  discardAndGoBack();
                  return;
                }
                discardAndNavigate(() => router.replace("/settings"));
              }}
            >
              放弃修改
            </Button>
          </>
        }
      />
    </div>
  );
}

function ProfileAccordionSection({
  title,
  description,
  defaultOpen = false,
  children,
}: {
  title: string;
  description: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details
      className="group theme-card mt-4 overflow-hidden rounded-[22px]"
      open={defaultOpen}
    >
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-primary">
            {title}
          </span>
          <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
            {description}
          </span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 border-t border-border/55 p-4">{children}</div>
    </details>
  );
}

function VisibilityField({
  label,
  hint,
  field,
  visibility,
  onOpen,
  children,
}: {
  label: string;
  hint?: string;
  field: ProfileFieldKey;
  visibility: ProfileFieldVisibility;
  onOpen: (field: ProfileFieldKey) => void;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <span className="min-w-0">
          <span className="block text-sm font-medium">{label}</span>
          {hint ? (
            <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
              {hint}
            </span>
          ) : null}
        </span>
        <VisibilityButton field={field} value={visibility} onOpen={onOpen} />
      </div>
      {children}
    </div>
  );
}

function VisibilityButton({
  field,
  value,
  onOpen,
}: {
  field: ProfileFieldKey;
  value: ProfileFieldVisibility;
  onOpen: (field: ProfileFieldKey) => void;
}) {
  const option = VISIBILITY_OPTIONS.find((item) => item.value === value)!;
  const Icon = option.icon;
  return (
    <button
      type="button"
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[12px] px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45"
      aria-label={`${PROFILE_FIELD_LABELS[field]}：${option.accessibleLabel}，点击修改`}
      onClick={() => onOpen(field)}
    >
      <Icon className="size-3.5" />
      {option.label.replace("可见", "")}
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <EditorField label={label}>{children}</EditorField>;
}

function TagEditor({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const tags = splitTags(value);

  function addTag() {
    const next = draft.trim().replace(/^#/, "");
    if (!next || tags.includes(next) || tags.length >= 12) return;
    onChange([...tags, next].join("，"));
    setDraft("");
  }

  return (
    <div className="rounded-[15px] border border-input bg-background p-2.5">
      {tags.length ? (
        <div className="mb-2 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex min-h-8 items-center gap-1 rounded-full bg-primary/10 px-3 text-xs font-semibold text-primary"
            >
              {tag}
              <button
                type="button"
                aria-label={`删除标签 ${tag}`}
                className="grid size-6 place-items-center rounded-full"
                onClick={() =>
                  onChange(tags.filter((item) => item !== tag).join("，"))
                }
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <input
          value={draft}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent px-1 text-sm outline-none"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" ||
              event.key === "，" ||
              event.key === ","
            ) {
              event.preventDefault();
              addTag();
            }
          }}
        />
        <button
          type="button"
          aria-label="添加标签"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground"
          onClick={addTag}
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}
