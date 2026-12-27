import { AppIcon } from "@/components/AppIcon";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { ProfileGender, ProfileViewModel, StudyStage } from "@/api/types";
import { formatGrade } from "@/lib/format-grade";
import { elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/* ------------------------------------------------------------------ labels */

const STUDY_STAGE_LABEL: Record<StudyStage, string> = {
  undergraduate: "本科",
  graduate: "研究生",
  other: "其他学段",
  unspecified: "",
};

const GENDER_LABEL: Record<ProfileGender, string> = {
  male: "男",
  female: "女",
  other: "其他",
  unspecified: "",
};

/** Compute age from an ISO birthDate (yyyy-mm-dd); "" when unparseable. */
function ageFromBirth(birthDate?: string | null): string {
  if (!birthDate) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate);
  if (!m) return "";
  const b = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(b.getTime())) return "";
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const beforeBirthday =
    now.getMonth() < b.getMonth() ||
    (now.getMonth() === b.getMonth() && now.getDate() < b.getDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 && age < 120 ? `${age} 岁` : "";
}

/* ----------------------------------------------------------- data model */

type SectionKey = "campus" | "personal" | "contact";

type DetailField = {
  key: string;
  label: string;
  /** Scalar value; takes precedence over tags. */
  value?: string;
  /** Tag list (interests / languages / canHelp). */
  tags?: string[];
  /** Copyable contact row (social accounts). */
  copyable?: boolean;
  hint?: string;
};

type Section = {
  key: SectionKey;
  title: string;
  description: string;
  icon: string;
  fields: DetailField[];
};

/** Public summary line (campus · 现居 · 家乡), shown under the identity card. */
export function buildProfileSummary(p: ProfileViewModel): Array<{
  key: string;
  icon: string;
  value: string;
}> {
  const out: Array<{ key: string; icon: string; value: string }> = [];
  const campus = [p.college, p.major, formatGrade(p.year)]
    .filter(Boolean)
    .join(" · ");
  if (campus) out.push({ key: "campus", icon: "school-outline", value: campus });
  if (p.currentRegion) out.push({ key: "region", icon: "location-outline", value: `现居 ${p.currentRegion}` });
  if (p.hometown) out.push({ key: "hometown", icon: "home-outline", value: `家乡 ${p.hometown}` });
  return out;
}

function buildSections(p: ProfileViewModel, isOwner: boolean): Section[] {
  const campusFields: DetailField[] = [];
  if (p.college) campusFields.push({ key: "college", label: "学院", value: p.college });
  if (p.major) campusFields.push({ key: "major", label: "专业", value: p.major });
  if (p.year) campusFields.push({ key: "year", label: "年级", value: p.year });
  const stage = p.studyStage ? STUDY_STAGE_LABEL[p.studyStage] : "";
  if (stage) campusFields.push({ key: "studyStage", label: "学段", value: stage });
  if (p.campusLocation) campusFields.push({ key: "campusLocation", label: "常用校区", value: p.campusLocation });

  const personalFields: DetailField[] = [];
  const gender = p.gender ? GENDER_LABEL[p.gender] : "";
  if (gender) personalFields.push({ key: "gender", label: "性别", value: gender });
  const age = ageFromBirth(p.birthDate);
  if (age) personalFields.push({ key: "age", label: "年龄", value: age });
  if (p.mbti) personalFields.push({ key: "mbti", label: "MBTI", value: p.mbti });
  if (p.interests?.length)
    personalFields.push({ key: "interests", label: "兴趣", tags: p.interests });
  if (p.languages?.length)
    personalFields.push({ key: "languages", label: "常用语言", tags: p.languages });
  if (p.currentStatus)
    personalFields.push({ key: "currentStatus", label: "当前状态", value: p.currentStatus });
  if (p.socialGoal)
    personalFields.push({ key: "socialGoal", label: "交友目的", value: p.socialGoal });
  if (p.canHelp?.length)
    personalFields.push({ key: "canHelp", label: "可以帮忙", tags: p.canHelp });

  // Contact group: only the owner sees sensitive social accounts. The App type
  // does not declare these, so read them defensively off the raw response.
  const contactFields: DetailField[] = [];
  if (isOwner) {
    const raw = (p as unknown as {
      socialAccounts?: { douyin?: string; wechat?: string; qq?: string } | null;
      campusAddress?: string | null;
    });
    if (raw.campusAddress)
      contactFields.push({ key: "campusAddress", label: "校园地址", value: raw.campusAddress });
    const sa = raw.socialAccounts ?? {};
    if (sa.douyin)
      contactFields.push({
        key: "douyin", label: "抖音号", value: sa.douyin, copyable: true, hint: "复制后前往抖音搜索",
      });
    if (sa.wechat)
      contactFields.push({
        key: "wechat", label: "微信号", value: sa.wechat, copyable: true, hint: "复制后前往微信搜索",
      });
    if (sa.qq)
      contactFields.push({
        key: "qq", label: "QQ 号", value: sa.qq, copyable: true, hint: "复制后前往 QQ 搜索",
      });
  }

  const sections: Section[] = [
    {
      key: "campus",
      title: "校园资料",
      description: "学院、专业、年级与常用校区",
      icon: "school-outline",
      fields: campusFields,
    },
    {
      key: "personal",
      title: "个性资料",
      description: "兴趣、语言与当前状态",
      icon: "sparkles-outline",
      fields: personalFields,
    },
  ];
  if (contactFields.length > 0) {
    sections.push({
      key: "contact",
      title: "联系资料",
      description: "校园地址与社交账号",
      icon: "at-circle-outline",
      fields: contactFields,
    });
  }
  return sections.filter((s) => s.fields.length > 0);
}

/* ------------------------------------------------------------------- view */

export function ProfileDetailsCard({
  profile,
  isOwner,
  onEdit,
}: {
  profile: ProfileViewModel;
  isOwner: boolean;
  /** Owner tap on a row → jump to edit (optional). */
  onEdit?: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const sections = useMemo(() => buildSections(profile, isOwner), [profile, isOwner]);

  if (sections.length === 0) return null;

  return (
    <View style={styles.wrap}>
      {sections.map((section) => (
        <View key={section.key} style={styles.card}>
          <View style={styles.sectionHead}>
            <View style={styles.sectionIcon}>
              <AppIcon name={section.icon} size={17} color={colors.brandInk} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              <Text style={styles.sectionDesc}>{section.description}</Text>
            </View>
          </View>

          {section.key === "contact" ? (
            <View style={styles.contactNote}>
              <AppIcon name="shield-checkmark-outline" size={12} color={colors.accentAmberFg} />
              <Text style={styles.contactNoteText}>
                联系方式仅自己可见，公开后可能被他人复制，请谨慎核对展示范围。
              </Text>
            </View>
          ) : null}

          <View style={styles.rows}>
            {section.fields.map((field, i) => (
              <Pressable
                key={field.key}
                onPress={onEdit}
                disabled={!onEdit}
                style={[styles.row, i > 0 && styles.rowDivider]}
                accessibilityRole={onEdit ? "button" : undefined}
              >
                <Text style={styles.rowLabel}>{field.label}</Text>
                <View style={styles.rowValue}>
                  {field.tags ? (
                    <View style={styles.tagWrap}>
                      {field.tags.map((t) => (
                        <View key={t} style={styles.tag}>
                          <Text style={styles.tagText} numberOfLines={1}>{t}</Text>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text style={styles.rowValueText}>{field.value}</Text>
                  )}
                  {field.hint ? <Text style={styles.rowHint}>{field.hint}</Text> : null}
                </View>
                {field.copyable ? (
                  <AppIcon name="copy-outline" size={15} color={colors.textTertiary} />
                ) : null}
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    wrap: { marginTop: spacing.md, marginHorizontal: spacing.lg, gap: spacing.md },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      ...elevation.cardSm,
    },
    sectionHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
    sectionIcon: {
      width: 34,
      height: 34,
      borderRadius: radius.sm + 3,
      backgroundColor: colors.brandSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    sectionTitle: { fontSize: fontSize.footnote, fontWeight: "800", color: colors.text },
    sectionDesc: { marginTop: 1, fontSize: fontSize.caption, color: colors.textTertiary },
    contactNote: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.xs,
      marginTop: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.md,
      backgroundColor: colors.accentAmberBg,
    },
    contactNoteText: { flex: 1, fontSize: fontSize.caption, color: colors.accentAmberFg, lineHeight: lineHeight.caption + 1 },
    rows: { marginTop: spacing.sm },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      paddingVertical: spacing.md,
      minHeight: 44,
    },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSoft },
    rowLabel: { width: 64, fontSize: fontSize.caption, color: colors.textTertiary },
    rowValue: { flex: 1 },
    rowValueText: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.text, lineHeight: lineHeight.footnote },
    rowHint: { marginTop: 2, fontSize: fontSize.badge, color: colors.textTertiary },
    tagWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
    tag: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 3,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
    },
    tagText: { fontSize: fontSize.caption, color: colors.textSecondary, fontWeight: "600" },
  });
}
