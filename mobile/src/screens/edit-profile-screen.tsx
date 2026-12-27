import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";

import { mediaApi } from "@/api/endpoints";
import { useSessionOperation } from "@/auth/use-session-operation";
import type {
  ProfileGender,
  ProfileUpdatePayload,
  ProfileViewModel,
  StudyStage,
} from "@/api/types";
import { useMyProfile, useUpdateProfile } from "@/hooks/queries";
import { resolveMediaUrl } from "@/lib/media";
import { keyboardAppearance } from "@/lib/haptics";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";

const MAX_NICKNAME = 30;
const MAX_HANDLE = 24;
const MAX_BIO = 300;
const MAX_MBTI = 8;
const MAX_TAGS = 12;

type PickedAvatar = {
  uri: string;
  mimeType: string;
  extension: "jpg" | "jpeg" | "png" | "webp";
  byteSize: number;
  width: number;
  height: number;
};

const STUDY_STAGE_OPTIONS: Array<{ value: StudyStage; label: string }> = [
  { value: "unspecified", label: "不填写" },
  { value: "undergraduate", label: "本科" },
  { value: "graduate", label: "研究生" },
  { value: "other", label: "其他" },
];

const GENDER_OPTIONS: Array<{ value: ProfileGender; label: string }> = [
  { value: "unspecified", label: "不填写" },
  { value: "male", label: "男" },
  { value: "female", label: "女" },
  { value: "other", label: "其他" },
];

const CAMPUS_OPTIONS = ["白云山校区", "大学城校区", "其他/校外"];

type FormState = {
  nickname: string;
  handle: string;
  bio: string;
  college: string;
  year: string;
  major: string;
  studyStage: StudyStage;
  campusLocation: string;
  hometown: string;
  currentRegion: string;
  gender: ProfileGender;
  birthDate: string;
  mbti: string;
  interests: string[];
  languages: string[];
  canHelp: string[];
  currentStatus: string;
  socialGoal: string;
};

function readForm(p: ProfileViewModel | undefined): FormState {
  return {
    nickname: p?.nickname ?? "",
    handle: p?.handle ?? "",
    bio: p?.bio ?? "",
    college: p?.college ?? "",
    year: p?.year ?? "",
    major: p?.major ?? "",
    studyStage: p?.studyStage ?? "unspecified",
    campusLocation: p?.campusLocation ?? "",
    hometown: p?.hometown ?? "",
    currentRegion: p?.currentRegion ?? "",
    gender: p?.gender ?? "unspecified",
    birthDate: p?.birthDate ?? "",
    mbti: p?.mbti ?? "",
    interests: p?.interests ?? [],
    languages: p?.languages ?? [],
    canHelp: p?.canHelp ?? [],
    currentStatus: p?.currentStatus ?? "",
    socialGoal: p?.socialGoal ?? "",
  };
}

/**
 * Full profile editor mirroring the web profile-settings surface:
 * basic / campus / region / personality sections, chip choice groups and tag
 * editors. Field-level visibility and cover photo are managed on web for now.
 * Avatar upload reuses the presigned media flow used by the composer.
 */
export function EditProfileScreen() {
  const sessionOperation = useSessionOperation();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);
  const profile = useMyProfile();
  const update = useUpdateProfile();

  const [form, setForm] = useState<FormState>(() => readForm(profile.data));
  const [avatar, setAvatar] = useState<PickedAvatar | null>(null);
  const [cover, setCover] = useState<PickedAvatar | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  useEffect(() => {
    if (profile.data && loadedId !== profile.data.id) {
      setForm(readForm(profile.data));
      setLoadedId(profile.data.id);
    }
  }, [profile.data, loadedId]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const initial = useMemo(() => readForm(profile.data), [profile.data]);
  const dirty =
    JSON.stringify(form) !== JSON.stringify(initial) ||
    avatar !== null ||
    cover !== null ||
    removeCover;
  const canSubmit = form.nickname.trim().length > 0 && dirty && !update.isPending;

  const displayedAvatar = avatar?.uri ?? resolveMediaUrl(profile.data?.avatarUrl ?? null);
  const displayedCover =
    cover?.uri ??
    (removeCover ? null : resolveMediaUrl((profile.data as any)?.cover?.publicUrl ?? (profile.data as any)?.coverUrl ?? null));

  const completeness = useMemo(() => {
    const fields = [
      form.nickname, form.bio, form.college, form.major, form.year,
      form.hometown, form.mbti, form.currentStatus,
      form.interests.length > 0, form.languages.length > 0,
    ];
    const filled = fields.filter((v) => (typeof v === "boolean" ? v : v.trim())).length;
    return {
      percent: Math.round((filled / fields.length) * 100),
      filled,
      total: fields.length,
      remaining: fields.length - filled,
    };
  }, [form]);

  const completenessHint =
    completeness.remaining === 0
      ? "主页已经很完整啦，同学一眼就能记住你 ✨"
      : completeness.percent >= 80
        ? `差一点点，再填 ${completeness.remaining} 项让主页更完整`
        : completeness.percent >= 50
          ? "不错的开始，继续补充让同学更想认识你"
          : "完善这些信息，能帮你在校园里遇到合拍的人";

  async function pickAvatar() {
    if (!sessionOperation.isCurrent()) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!sessionOperation.isCurrent()) return;
    if (!permission.granted) {
      setError("需要相册权限才能更换头像，请在系统设置中允许访问相册。");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: false,
      // 头像方形裁剪：交给系统裁剪器，用户自己选需要展示的那一块。
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
      exif: false,
    });
    if (!sessionOperation.isCurrent()) return;
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setAvatar({
      uri: asset.uri,
      mimeType: asset.mimeType ?? "image/jpeg",
      extension: inferExtension(asset.mimeType ?? "image/jpeg", asset.uri),
      byteSize: asset.fileSize ?? 0,
      width: asset.width ?? 0,
      height: asset.height ?? 0,
    });
    setError(null);
  }

  async function pickCover() {
    if (!sessionOperation.isCurrent()) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!sessionOperation.isCurrent()) return;
    if (!permission.granted) {
      setError("需要相册权限才能更换背景，请在系统设置中允许访问相册。");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: false,
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
      exif: false,
    });
    if (!sessionOperation.isCurrent()) return;
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setCover({
      uri: asset.uri,
      mimeType: asset.mimeType ?? "image/jpeg",
      extension: inferExtension(asset.mimeType ?? "image/jpeg", asset.uri),
      byteSize: asset.fileSize ?? 0,
      width: asset.width ?? 0,
      height: asset.height ?? 0,
    });
    setRemoveCover(false);
    setError(null);
  }

  async function uploadMedia(picked: PickedAvatar, purpose: "avatar" | "cover") {
    sessionOperation.check();
    const ticket = await mediaApi.requestUpload({
      mimeType: picked.mimeType,
      byteSize: picked.byteSize || 1,
      purpose,
      extension: picked.extension,
    });
    sessionOperation.check();
    const response = await fetch(picked.uri);
    sessionOperation.check();
    const bytes = await response.arrayBuffer();
    sessionOperation.check();
    await mediaApi.uploadBinary(ticket, bytes, picked.mimeType);
    sessionOperation.check();
    const completed = await mediaApi.complete({
      mediaId: ticket.mediaId ?? ticket.key,
      width: picked.width || undefined,
      height: picked.height || undefined,
    });
    sessionOperation.check();
    return completed.id;
  }

  async function submit() {
    if (!canSubmit) return;
    try {
      sessionOperation.check();
      setError(null);
      if (form.birthDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(form.birthDate.trim())) {
        setError("生日格式应为 YYYY-MM-DD，例如 2003-09-01。");
        return;
      }
      let avatarMediaId: string | null | undefined;
      let coverMediaId: string | null | undefined;
      if (avatar) avatarMediaId = await uploadMedia(avatar, "avatar");
      sessionOperation.check();
      if (cover) coverMediaId = await uploadMedia(cover, "cover");
      sessionOperation.check();
      if (removeCover) coverMediaId = null;

      const blankToNull = (v: string) => (v.trim() ? v.trim() : null);
      const payload: ProfileUpdatePayload = {
        nickname: form.nickname.trim(),
        handle: form.handle.trim() || undefined,
        bio: form.bio.trim() || null,
        college: form.college.trim() || undefined,
        year: form.year.trim() || undefined,
        major: blankToNull(form.major),
        studyStage: form.studyStage,
        campusLocation: form.campusLocation || null,
        hometown: blankToNull(form.hometown),
        currentRegion: blankToNull(form.currentRegion),
        gender: form.gender,
        birthDate: form.birthDate.trim() || null,
        mbti: form.mbti.trim() ? form.mbti.trim().toUpperCase() : null,
        interests: form.interests,
        languages: form.languages,
        canHelp: form.canHelp,
        currentStatus: blankToNull(form.currentStatus),
        socialGoal: blankToNull(form.socialGoal),
        avatarMediaId,
        coverMediaId: cover ? coverMediaId : removeCover ? null : undefined,
      };
      await update.mutateAsync({ ...payload, assertSession: sessionOperation.check });
      sessionOperation.check();
      navigation.goBack();
    } catch (caught) {
      if (!sessionOperation.isCurrent()) return;
      setError((caught as Error).message || "保存失败，请稍后重试。");
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}
        keyboardShouldPersistTaps="handled"
      >
        <View>
          <Pressable onPress={pickCover} style={styles.coverBand} accessibilityRole="button" accessibilityLabel="更换背景封面">
            {displayedCover ? (
              <Image source={{ uri: displayedCover }} style={styles.coverImg} contentFit="cover" transition={150} cachePolicy="memory-disk" />
            ) : (
              <View style={styles.coverFallback} />
            )}
            <View style={styles.coverBtnRow}>
              <View style={styles.coverBtn}>
                <AppIcon name="image-outline" size={13} color="#fff" />
                <Text style={styles.coverBtnText}>更换背景</Text>
              </View>
              {displayedCover ? (
                <Pressable
                  onPress={() => {
                    setCover(null);
                    setRemoveCover(true);
                  }}
                  style={({ pressed }) => [
                    styles.coverBtn,
                    styles.coverBtnDanger,
                    { opacity: pressed ? 0.8 : 1 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="移除封面"
                >
                  <AppIcon name="trash-outline" size={13} color="#fff" />
                  <Text style={styles.coverBtnText}>移除</Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>
          <Pressable onPress={pickAvatar} style={styles.avatarOnCover} accessibilityRole="button" accessibilityLabel="更换头像">
            {displayedAvatar ? (
              <Image source={{ uri: displayedAvatar }} style={styles.avatar} contentFit="cover" transition={150} cachePolicy="memory-disk" />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarInitials}>{(profile.data?.initials ?? form.nickname ?? "我").slice(0, 2)}</Text>
              </View>
            )}
            <View style={styles.avatarBadge}><Text style={styles.avatarBadgeText}>更换</Text></View>
          </Pressable>
        </View>

        <View style={styles.completeRow}>
          <Text style={styles.completeLabel}>资料完整度 {completeness.percent}%</Text>
          <View style={styles.completeTrack}><View style={[styles.completeFill, { width: `${completeness.percent}%` }]} /></View>
        </View>
        <Text style={styles.completeHint}>{completenessHint}</Text>

        <SectionCard title="基本资料" description="最关键的资料放在最前面，三十秒就能填完">
          <Field label="昵称">
            <ThemedInput
              value={form.nickname}
              onChangeText={(v) => set("nickname", v.slice(0, MAX_NICKNAME))}
              placeholder="你的昵称"
              maxLength={MAX_NICKNAME}
              accessibilityLabel="昵称"
            />
          </Field>
          <Field label="性别">
            <ChoiceGroup
              options={GENDER_OPTIONS}
              value={form.gender}
              onChange={(v) => set("gender", v)}
              accessibilityLabel="性别"
            />
          </Field>
          <Field label="生日" hint="主页只显示年龄，不显示具体日期">
            <ThemedInput
              value={form.birthDate}
              onChangeText={(v) => set("birthDate", v)}
              placeholder="例如 2003-09-01"
              autoCapitalize="none"
            />
          </Field>
          <Field label="用户名">
            <View style={styles.handleInput}>
              <Text style={styles.handleAt}>@</Text>
              <TextInput
                value={form.handle}
                onChangeText={(v) =>
                  set("handle", v.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, MAX_HANDLE))
                }
                placeholder="英文用户名"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.handleTextInput}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={MAX_HANDLE}
                accessibilityLabel="用户名"
              />
            </View>
          </Field>
          <Field label="个人简介" counter={`${form.bio.length}/${MAX_BIO}`}>
            <ThemedInput
              value={form.bio}
              onChangeText={(v) => set("bio", v.slice(0, MAX_BIO))}
              placeholder="介绍一下自己…"
              multiline
              minHeight={88}
              maxLength={MAX_BIO}
              accessibilityLabel="个人简介"
            />
          </Field>
        </SectionCard>

        <SectionCard title="校园资料" description="用于主页介绍，不等同于校园身份认证">
          <Field label="学段">
            <ChoiceGroup
              options={STUDY_STAGE_OPTIONS}
              value={form.studyStage}
              onChange={(v) => set("studyStage", v)}
              accessibilityLabel="学段"
            />
          </Field>
          <Field label="学院">
            <ThemedInput value={form.college} onChangeText={(v) => set("college", v)} placeholder="选填" />
          </Field>
          <Field label="年级">
            <ThemedInput value={form.year} onChangeText={(v) => set("year", v)} placeholder="例如 2025级" />
          </Field>
          <Field label="专业">
            <ThemedInput value={form.major} onChangeText={(v) => set("major", v)} placeholder="选填" />
          </Field>
          <Field label="常用校区">
            <ChoiceGroup
              options={[
                { value: "", label: "不填写" },
                ...CAMPUS_OPTIONS.map((c) => ({ value: c, label: c })),
              ]}
              value={form.campusLocation}
              onChange={(v) => set("campusLocation", v)}
              accessibilityLabel="常用校区"
            />
          </Field>
        </SectionCard>

        <SectionCard title="地区" description="保留家乡和当前地区">
          <Field label="家乡">
            <ThemedInput value={form.hometown} onChangeText={(v) => set("hometown", v)} placeholder="选填" />
          </Field>
          <Field label="当前地区">
            <ThemedInput
              value={form.currentRegion}
              onChangeText={(v) => set("currentRegion", v)}
              placeholder="选填"
            />
          </Field>
        </SectionCard>

        <SectionCard title="个性资料" description="兴趣、状态和你愿意提供的帮助（都可以留空）">
          <Field label="MBTI">
            <ThemedInput
              value={form.mbti}
              onChangeText={(v) => set("mbti", v.toUpperCase().slice(0, MAX_MBTI))}
              placeholder="例如 ENFP"
              autoCapitalize="characters"
              maxLength={MAX_MBTI}
            />
          </Field>
          <Field label="兴趣" hint={`最多 ${MAX_TAGS} 项`}>
            <TagInput
              tags={form.interests}
              onChange={(tags) => set("interests", tags)}
              placeholder="添加兴趣，例如摄影"
              max={MAX_TAGS}
            />
          </Field>
          <Field label="常用语言" hint={`最多 ${MAX_TAGS} 项`}>
            <TagInput
              tags={form.languages}
              onChange={(tags) => set("languages", tags)}
              placeholder="例如粤语、英语"
              max={MAX_TAGS}
            />
          </Field>
          <Field label="当前状态">
            <ThemedInput
              value={form.currentStatus}
              onChangeText={(v) => set("currentStatus", v)}
              placeholder="例如：备考中 / 想找球友"
            />
          </Field>
          <Field label="交友目的">
            <ThemedInput
              value={form.socialGoal}
              onChangeText={(v) => set("socialGoal", v.slice(0, 120))}
              placeholder="例如：找饭搭子、认识同专业同学"
              maxLength={120}
            />
          </Field>
          <Field label="我能提供的帮助" hint={`最多 ${MAX_TAGS} 项`}>
            <TagInput
              tags={form.canHelp}
              onChange={(tags) => set("canHelp", tags)}
              placeholder="添加能力，例如英语口语"
              max={MAX_TAGS}
            />
          </Field>
        </SectionCard>

        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
        <View style={{ height: 96 }} />
      </ScrollView>

      <View style={[styles.fixedCta, { paddingBottom: insets.bottom + spacing.sm }]}>
        <Pressable
          onPress={submit}
          disabled={!canSubmit}
          style={({ pressed }) => [
            styles.submit,
            !canSubmit && styles.submitDisabled,
            pressed && canSubmit && styles.submitPressed,
          ]}
          accessibilityRole="button"
        >
          {update.isPending ? (
            <ActivityIndicator size="small" color={colors.textInverse} />
          ) : (
            <Text style={styles.submitLabel}>保存资料</Text>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

/* ------------------------------------------------------------- form pieces */

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {description ? <Text style={styles.sectionDesc}>{description}</Text> : null}
      </View>
      <View style={styles.sectionCard}>{children}</View>
    </View>
  );
}

function Field({
  label,
  hint,
  counter,
  children,
}: {
  label: string;
  hint?: string;
  counter?: string;
  children: React.ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.field}>
      <View style={styles.fieldLabelRow}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {counter ? <Text style={styles.fieldHint}>{counter}</Text> : null}
      </View>
      {children}
      {hint && !counter ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

function ThemedInput({
  value,
  onChangeText,
  placeholder,
  multiline,
  minHeight,
  maxLength,
  accessibilityLabel,
  autoCapitalize,
  autoCorrect,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  minHeight?: number;
  maxLength?: number;
  accessibilityLabel?: string;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  autoCorrect?: boolean;
}) {
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textTertiary}
      cursorColor={colors.brand}
      selectionColor={colors.brand}
      keyboardAppearance={keyboard}
      style={[styles.input, multiline && styles.multiline, minHeight ? { minHeight } : null]}
      multiline={multiline}
      textAlignVertical={multiline ? "top" : "center"}
      maxLength={maxLength}
      accessibilityLabel={accessibilityLabel}
      autoCapitalize={autoCapitalize}
      autoCorrect={autoCorrect}
    />
  );
}

function ChoiceGroup<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  accessibilityLabel?: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.choiceWrap} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value || "empty"}
            onPress={() => onChange(opt.value)}
            style={[styles.choiceChip, active && styles.choiceChipActive]}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.choiceChipText, active && styles.choiceChipTextActive]}>{opt.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TagInput({
  tags,
  onChange,
  placeholder,
  max,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder: string;
  max: number;
}) {
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);
  const [draft, setDraft] = useState("");

  const commit = () => {
    const token = draft.trim().replace(/[,，、]+$/, "");
    if (!token) {
      setDraft("");
      return;
    }
    if (tags.includes(token)) {
      setDraft("");
      return;
    }
    if (tags.length >= max) {
      setDraft("");
      return;
    }
    onChange([...tags, token]);
    setDraft("");
  };

  const onChangeText = (v: string) => {
    // Commit on comma (ASCII or full-width) or ideographic comma.
    if (/[,，、]$/.test(v)) {
      const token = v.slice(0, -1).trim();
      if (token && !tags.includes(token) && tags.length < max) onChange([...tags, token]);
      setDraft("");
      return;
    }
    setDraft(v);
  };

  return (
    <View style={styles.tagBox}>
      {tags.length > 0 ? (
        <View style={styles.tagChips}>
          {tags.map((tag) => (
            <View key={tag} style={styles.tagChip}>
              <Text style={styles.tagChipText}>{tag}</Text>
              <Pressable
                onPress={() => onChange(tags.filter((t) => t !== tag))}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`移除${tag}`}
              >
                <AppIcon name="close" size={13} color={colors.textSecondary} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {tags.length < max ? (
        <TextInput
          value={draft}
          onChangeText={onChangeText}
          onSubmitEditing={commit}
          onBlur={commit}
          placeholder={tags.length >= max ? `最多 ${max} 项` : placeholder}
          placeholderTextColor={colors.textTertiary}
          cursorColor={colors.brand}
          keyboardAppearance={keyboard}
          style={styles.tagInput}
          returnKeyType="done"
          accessibilityLabel={placeholder}
        />
      ) : null}
    </View>
  );
}

function inferExtension(
  mimeType: string,
  uri: string,
): "jpg" | "jpeg" | "png" | "webp" {
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("webp")) return "webp";
  if (mimeType.includes("jpeg")) return "jpeg";
  const match = /\.([a-z0-9]+)$/i.exec(uri);
  const ext = match?.[1]?.toLowerCase();
  if (ext === "png" || ext === "webp" || ext === "jpeg" || ext === "jpg") return ext;
  return "jpg";
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  coverBand: { height: 168, backgroundColor: colors.brand },
  coverImg: { ...StyleSheet.absoluteFillObject },
  coverFallback: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.brand },
  coverBtnRow: { position: "absolute", right: spacing.md, bottom: spacing.md, flexDirection: "row", alignItems: "center", gap: 8 },
  coverBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.4)" },
  coverBtnDanger: { backgroundColor: "rgba(220,38,38,0.72)" },
  coverBtnText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  avatarOnCover: { position: "absolute", left: spacing.lg, bottom: -34, borderWidth: 3, borderColor: colors.surface, borderRadius: 50 },
  completeRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: 44, marginBottom: spacing.xs },
  completeLabel: { fontSize: fontSize.caption, fontWeight: "700", color: colors.textSecondary },
  completeTrack: { flex: 1, height: 5, borderRadius: 999, backgroundColor: colors.surfaceMuted },
  completeFill: { height: "100%", borderRadius: 999, backgroundColor: colors.brand },
  completeHint: { marginHorizontal: spacing.lg, marginTop: 6, fontSize: fontSize.caption, color: colors.brandInk, fontWeight: "600" },
  fixedCta: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  avatarWrap: { alignSelf: "center", marginTop: spacing.xl },
  avatar: { width: 92, height: 92, borderRadius: 46 },
  avatarFallback: { backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" },
  avatarInitials: { fontSize: fontSize.headline, fontWeight: "700", color: colors.brand },
  avatarBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.overlay,
  },
  avatarBadgeText: { fontSize: 10, color: colors.textInverse, fontWeight: "600" },
  section: { marginHorizontal: spacing.lg, marginTop: spacing.lg },
  sectionHead: { marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  sectionTitle: { fontSize: fontSize.body, fontWeight: "800", color: colors.text },
  sectionDesc: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  field: { paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  fieldLabelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  fieldLabel: { fontSize: fontSize.caption, fontWeight: "700", color: colors.textSecondary, marginBottom: 8 },
  fieldHint: { fontSize: 11, color: colors.textTertiary, marginTop: 4 },
  input: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    fontSize: fontSize.body,
    color: colors.text,
  },
  multiline: { minHeight: 88 },
  handleInput: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  handleAt: { fontSize: fontSize.body, color: colors.textTertiary },
  handleTextInput: { flex: 1, paddingVertical: spacing.sm + 2, paddingLeft: 4, fontSize: fontSize.body, color: colors.text },
  choiceWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choiceChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  choiceChipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
  choiceChipText: { fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "600" },
  choiceChipTextActive: { color: colors.brandInk },
  tagBox: {
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    minHeight: 44,
    justifyContent: "center",
  },
  tagChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tagChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  tagChipText: { fontSize: fontSize.caption, color: colors.brandInk, fontWeight: "600" },
  tagInput: { paddingHorizontal: spacing.sm + 2, paddingVertical: 4, fontSize: fontSize.body, color: colors.text },
  errorBanner: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
  },
  errorText: { fontSize: fontSize.caption, color: colors.dangerInk },
  submit: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    paddingVertical: spacing.md + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    alignItems: "center",
  },
  submitPressed: { backgroundColor: colors.brandPressed },
  submitDisabled: { backgroundColor: colors.borderStrong },
  submitLabel: { color: colors.textInverse, fontSize: fontSize.body, fontWeight: "700" },
  });
}
