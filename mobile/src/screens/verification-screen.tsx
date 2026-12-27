import { AppIcon } from "@/components/AppIcon";
import { useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/auth/auth-context";
import { ApiError } from "@/api/envelope";
import { growthApi } from "@/api/endpoints";
import type {
  CampusAccessStatus,
  ChsiSubmitResult,
  VerificationRequest,
} from "@/api/types";
import { useMyVerifications } from "@/hooks/queries";
import { ErrorState, LoadingState } from "@/components/states";
import { toast } from "@/components/feedback";
import {
  CHSI_CODE_LENGTH,
  isSupportedChsiInput,
  isValidChsiCode,
  normalizeChsiCode,
} from "@/lib/chsi-code";
import { accents, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * 本校在校生认证屏。
 *
 * 1:1 对齐 Web components/verification-client.tsx（唯一事实来源）：
 *  - 只留学信网《教育部学籍在线验证报告》一条公开申请路径；
 *  - 上传学生证 / 校园邮箱仅作为历史记录展示，不再作为新申请入口；
 *  - 提交前必须先完成账号邮箱验证（前置门）；
 *  - 状态机 unverified / pending / needs_changes / approved；
 *  - 提交结果四种文案由 duplicateReview / resubmitted / idempotent 驱动。
 */

function campusStatusLabel(status?: CampusAccessStatus | null): string {
  if (status === "approved") return "身份已认证";
  if (status === "pending") return "认证审核中";
  if (status === "needs_changes") return "认证材料待补充";
  if (status === "rejected") return "认证未通过";
  if (status === "revoked") return "认证已撤销";
  return "身份待认证";
}

function methodLabel(method?: string | null): string {
  if (method === "chsi_manual") return "学信网人工核验";
  if (method === "campus_email") return "校园邮箱辅助核验";
  if (method === "school_sso") return "学校统一身份";
  return "历史人工资料审核";
}

function formatDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

function friendlyError(error: unknown): string {
  return error instanceof ApiError ? error.message : "操作失败，请稍后再试。";
}

export function VerificationScreen() {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();
  const navigation = useNavigation();
  const { session, refresh: refreshSession, loading: authLoading } = useAuth();
  const verifications = useMyVerifications();

  const [chsiCode, setChsiCode] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const rows = verifications.data ?? [];
  const studentRecords = rows.filter((item) => item.type === "student");
  // 服务端按 createdAt 倒序返回，studentRecords[0] 即最新一条。
  const latest = studentRecords[0] as VerificationRequest | undefined;
  const approvedRecords = studentRecords.filter((item) => item.status === "approved");
  const legacyStatus = session?.user?.campusAccessStatus;
  const rawStatus: string | undefined = studentRecords.some((item) => item.status === "approved")
    ? "approved"
    : latest?.status ??
      (legacyStatus === "approved" ? "unverified" : legacyStatus) ??
      "unverified";
  const status: CampusAccessStatus =
    !rawStatus || rawStatus === "draft" ? "unverified" : (rawStatus as CampusAccessStatus);

  const normalized = normalizeChsiCode(chsiCode);
  const chsiInputError = chsiCode && !isSupportedChsiInput(chsiCode)
    ? "只支持英文字母、数字、空格和连字符，请检查输入。"
    : chsiCode && normalized.length !== CHSI_CODE_LENGTH
      ? `去除空格和连字符后应为 ${CHSI_CODE_LENGTH} 位。`
      : "";

  const detail =
    status === "approved"
      ? "认证默认有效 12 个月；到期前会提醒重新认证。"
      : status === "needs_changes"
        ? latest?.reviewNote || "请按审核说明重新提交新的在线验证码。"
        : status === "pending"
          ? "申请正在人工审核，你仍可继续使用普通社区功能。"
          : "社区基础功能已开放，认证仅用于增加公开可信度。";

  const emailVerified = Boolean(session?.user?.emailVerified);
  const loading = authLoading || verifications.isLoading;

  async function submit() {
    if (!isValidChsiCode(chsiCode) || latest?.status === "pending") return;
    setBusy(true);
    setNotice("");
    try {
      const result = await growthApi.submitChsi({ code: normalized });
      setChsiCode("");
      setNotice(noticeForResult(result));
      await Promise.all([verifications.refetch(), refreshSession()]);
    } catch (error) {
      const message = friendlyError(error);
      setNotice(message);
      toast(message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}
      refreshControl={
        <RefreshControl
          refreshing={verifications.isRefetching}
          onRefresh={() => void verifications.refetch()}
          tintColor={colors.brand}
        />
      }
    >
      {/* Hero（对齐 Web IdentityVerificationHero） */}
      <View style={[styles.hero, { backgroundColor: colors.brandSoft }]}>
        <AppIcon name="shield-checkmark" size={28} color={colors.brand} />
        <Text style={[styles.heroTitle, { color: colors.text }]}>
          让同学知道你是真实校园用户
        </Text>
        <Text style={[styles.heroBody, { color: colors.textSecondary }]}>
          不认证也能正常发帖、回复、私信和使用圈子。认证通过后，昵称旁会显示身份标识。
        </Text>
        <Text style={[styles.heroSub, { color: colors.textTertiary }]}>
          认证由校园同学圈提供，不代表学校官方认证。
        </Text>
      </View>

      {/* Public Beta 开放范围 */}
      <View style={[styles.betaCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.betaTitle, { color: colors.text }]}>Public Beta 当前开放范围</Text>
        <Text style={[styles.betaBody, { color: colors.textSecondary }]}>
          当前只开放本校在校生认证。校友、教职人员等历史认证事实继续保留，新的公开申请入口暂未开放。
        </Text>
      </View>

      {/* 当前身份状态 */}
      <View style={[styles.statusCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.statusIcon, { backgroundColor: colors.brandSoft }]}>
          <AppIcon name="shield-checkmark-outline" size={22} color={colors.brand} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.statusEyebrow, { color: colors.textTertiary }]}>当前身份状态</Text>
          <Text style={[styles.statusLabel, { color: colors.text }]}>{campusStatusLabel(status)}</Text>
          <Text style={[styles.statusDetail, { color: colors.textSecondary }]}>{detail}</Text>
        </View>
      </View>

      {loading ? (
        <LoadingState label="正在加载认证状态" />
      ) : verifications.isError ? (
        <ErrorState
          message={(verifications.error as Error).message}
          onRetry={() => void verifications.refetch()}
        />
      ) : !emailVerified ? (
        /* 前置门：账号邮箱未验证 */
        <View style={[styles.gateCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.gateTitle, { color: colors.text }]}>请先完成账号邮箱验证</Text>
          <Text style={[styles.gateBody, { color: colors.textSecondary }]}>
            账号邮箱只用于登录安全，不等于校园身份认证。
          </Text>
          <Pressable
            onPress={() => navigation.navigate("AccountSecurity")}
            style={({ pressed }) => [styles.gateButton, { backgroundColor: colors.brand }, pressed && { opacity: 0.85 }]}
          >
            <Text style={[styles.gateButtonText, { color: colors.textInverse }]}>前往账号安全</Text>
          </Pressable>
        </View>
      ) : status === "approved" ? (
        /* 已通过：展示认证记录 */
        <View style={{ marginTop: spacing.lg }}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>认证记录</Text>
          <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
            {approvedRecords.map((record) => (
              <View
                key={record.id}
                style={[styles.recordRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.recordMethod, { color: colors.text }]}>
                    {methodLabel(record.method)}
                  </Text>
                  <Text style={[styles.recordMeta, { color: colors.textTertiary }]}>
                    本校在校生 · 已核验
                    {record.expiresAt ? ` · 有效至 ${formatDate(record.expiresAt)}` : ""}
                  </Text>
                </View>
                <Text style={[styles.recordBadge, { color: colors.brand }]}>已通过</Text>
              </View>
            ))}
            {approvedRecords.length === 0 ? (
              <Text style={[styles.emptyNote, { color: colors.textTertiary }]}>暂无已通过的认证记录。</Text>
            ) : null}
          </View>
        </View>
      ) : (
        /* 提交在线验证码（唯一公开申请路径） */
        <View style={{ marginTop: spacing.lg, gap: spacing.md }}>
          <View>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {latest?.status === "needs_changes" ? "重新提交在线验证码" : "提交在线验证码"}
            </Text>
            <Text style={[styles.sectionSub, { color: colors.textSecondary }]}>
              {latest?.status === "needs_changes"
                ? latest.reviewNote || "请使用新的有效报告验证码重新提交。"
                : "只需一次提交，不上传报告文件或个人证件"}
            </Text>
          </View>

          <View style={[styles.methodCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.methodHeader}>
              <View style={[styles.methodIcon, { backgroundColor: colors.surfaceMuted }]}>
                <AppIcon name="document-text-outline" size={20} color={colors.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.methodTitle, { color: colors.text }]}>
                  学信网《教育部学籍在线验证报告》
                </Text>
                <Text style={[styles.methodStatus, { color: colors.brand }]}>
                  {latest ? campusStatusLabel(latest.status as CampusAccessStatus) : "推荐"}
                </Text>
              </View>
            </View>
            <Text style={[styles.methodDesc, { color: colors.textSecondary }]}>
              输入报告中的 16 位在线验证码，由审核人员在学信网官方页面人工核验。
            </Text>

            <View style={{ marginTop: spacing.md }}>
              <TextInput
                value={chsiCode}
                onChangeText={setChsiCode}
                placeholder="请输入 16 位验证码"
                placeholderTextColor={colors.textTertiary}
                autoCapitalize="characters"
                autoCorrect={false}
                spellCheck={false}
                maxLength={64}
                style={[
                  styles.chsiInput,
                  {
                    color: colors.text,
                    borderColor: chsiInputError ? colors.danger : colors.border,
                    backgroundColor: colors.surfaceMuted,
                  },
                ]}
              />
              <Text
                style={[
                  styles.chsiHelp,
                  { color: chsiInputError ? colors.danger : colors.textTertiary },
                ]}
              >
                {chsiInputError || "支持字母、数字以及复制时带入的空格或连字符；提交时会统一转为大写。"}
              </Text>

              {/* 隐私承诺 */}
              <View style={[styles.privacyBox, { backgroundColor: colors.surfaceMuted }]}>
                <Text style={[styles.privacyLine, { color: colors.textSecondary }]}>
                  验证码只用于核验本校在校生身份，不长期保存原文。
                </Text>
                <Text style={[styles.privacyLine, { color: colors.textSecondary }]}>
                  平台不会索取身份证、学生证、学号、报告 PDF、自拍、学信网密码或校园门户密码。
                </Text>
                <Text style={[styles.privacyLine, { color: colors.textSecondary }]}>
                  认证只证明身份属性，不构成交易或线下交往的安全担保。
                </Text>
              </View>

              {/* 两个外链按钮 */}
              <View style={styles.linkRow}>
                <Pressable
                  onPress={() => navigation.navigate("CampusVerificationHelp")}
                  style={({ pressed }) => [
                    styles.linkButton,
                    { borderColor: colors.border, backgroundColor: colors.surface },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <AppIcon name="help-circle-outline" size={16} color={colors.brand} />
                  <Text style={[styles.linkButtonText, { color: colors.brand }]}>如何获取在线验证码</Text>
                </Pressable>
                <Pressable
                  onPress={() => navigation.navigate("CampusVerificationHelp", { scrollToPrivacy: true })}
                  style={({ pressed }) => [
                    styles.linkButton,
                    { borderColor: colors.border, backgroundColor: colors.surface },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <AppIcon name="shield-checkmark-outline" size={16} color={colors.brand} />
                  <Text style={[styles.linkButtonText, { color: colors.brand }]}>认证与隐私说明</Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => void submit()}
                disabled={busy || !isValidChsiCode(chsiCode) || latest?.status === "pending"}
                style={({ pressed }) => [
                  styles.submitButton,
                  {
                    backgroundColor: colors.brand,
                    opacity: busy || !isValidChsiCode(chsiCode) || latest?.status === "pending" ? 0.5 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                {busy ? (
                  <AppIcon name="sync" size={18} color={colors.textInverse} />
                ) : null}
                <Text style={[styles.submitButtonText, { color: colors.textInverse }]}>
                  {latest?.status === "pending"
                    ? "审核中"
                    : latest?.status === "needs_changes"
                      ? "重新提交认证"
                      : "提交在校生认证"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* 提交结果 / 错误条（对齐 Web role=status 提示块） */}
      {notice ? (
        <View style={[styles.notice, { backgroundColor: colors.brandSoft }]}>
          <Text style={[styles.noticeText, { color: colors.brandInk }]}>{notice}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

function noticeForResult(result: ChsiSubmitResult): string {
  if (result.duplicateReview) {
    return "申请已进入重复凭证人工复核，不会自动拒绝或封禁账号。";
  }
  if (result.resubmitted) {
    return "新的在线验证码已重新提交，申请已回到审核队列。";
  }
  if (result.idempotent) {
    return "该申请已在审核队列中，无需重复提交。";
  }
  return "申请已提交。审核人员会在学信网官方页面人工核验。";
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    hero: {
      borderRadius: radius.xl,
      padding: spacing.lg,
      gap: spacing.xs,
    },
    heroTitle: { fontSize: fontSize.titleLg, fontWeight: "900" },
    heroBody: { fontSize: fontSize.footnote, lineHeight: lineHeight.body, marginTop: spacing.xxs },
    heroSub: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, marginTop: spacing.sm },
    betaCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      padding: spacing.md,
      marginTop: spacing.md,
    },
    betaTitle: { fontSize: fontSize.footnote, fontWeight: "700" },
    betaBody: { fontSize: fontSize.caption, lineHeight: lineHeight.body, marginTop: spacing.xs },
    statusCard: {
      flexDirection: "row",
      gap: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      padding: spacing.md,
      marginTop: spacing.md,
    },
    statusIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    statusEyebrow: { fontSize: fontSize.caption },
    statusLabel: { fontSize: fontSize.body, fontWeight: "800", marginTop: 1 },
    statusDetail: { fontSize: fontSize.caption, lineHeight: lineHeight.body, marginTop: 2 },
    gateCard: {
      borderRadius: radius.xl,
      borderWidth: 1,
      padding: spacing.xl,
      marginTop: spacing.lg,
      alignItems: "center",
    },
    gateTitle: { fontSize: fontSize.bodyLarge, fontWeight: "700", textAlign: "center" },
    gateBody: { fontSize: fontSize.footnote, lineHeight: lineHeight.body, marginTop: spacing.sm, textAlign: "center" },
    gateButton: {
      marginTop: spacing.md,
      height: 48,
      borderRadius: radius.md,
      paddingHorizontal: spacing.xl,
      alignItems: "center",
      justifyContent: "center",
    },
    gateButtonText: { fontSize: fontSize.body, fontWeight: "700" },
    sectionTitle: { fontSize: fontSize.body, fontWeight: "800" },
    sectionSub: { fontSize: fontSize.caption, lineHeight: lineHeight.body, marginTop: spacing.xxs },
    recordRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      padding: spacing.md,
    },
    recordMethod: { fontSize: fontSize.footnote, fontWeight: "700" },
    recordMeta: { fontSize: fontSize.caption, marginTop: 2 },
    recordBadge: { fontSize: fontSize.caption, fontWeight: "700" },
    emptyNote: { fontSize: fontSize.caption, textAlign: "center", padding: spacing.md },
    methodCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      padding: spacing.md,
    },
    methodHeader: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
    methodIcon: {
      width: 40,
      height: 40,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
    },
    methodTitle: { fontSize: fontSize.footnote, fontWeight: "700" },
    methodStatus: { fontSize: fontSize.caption, fontWeight: "600", marginTop: 1 },
    methodDesc: { fontSize: fontSize.caption, lineHeight: lineHeight.body, marginTop: spacing.sm },
    chsiInput: {
      borderWidth: 1,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      height: 48,
      fontSize: fontSize.body,
      letterSpacing: 1,
    },
    chsiHelp: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, marginTop: spacing.xs },
    privacyBox: {
      borderRadius: radius.md,
      padding: spacing.md,
      marginTop: spacing.md,
      gap: spacing.xs,
    },
    privacyLine: { fontSize: fontSize.caption, lineHeight: lineHeight.body },
    linkRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
    linkButton: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xxs,
      height: 44,
      borderRadius: radius.md,
      borderWidth: 1,
    },
    linkButtonText: { fontSize: fontSize.caption, fontWeight: "700" },
    submitButton: {
      marginTop: spacing.md,
      height: 52,
      borderRadius: radius.md,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
    },
    submitButtonText: { fontSize: fontSize.body, fontWeight: "800" },
    notice: {
      borderRadius: radius.md,
      padding: spacing.md,
      marginTop: spacing.lg,
    },
    noticeText: { fontSize: fontSize.footnote, lineHeight: lineHeight.body, fontWeight: "600" },
  });
}
