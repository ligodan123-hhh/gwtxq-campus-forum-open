import { AppIcon } from "@/components/AppIcon";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { activitiesApi, type ActivityDetail } from "@/api/endpoints";
import { confirm, toast } from "@/components/feedback";
import { ErrorState, LoadingState } from "@/components/states";
import { hapticLight, hapticSelection } from "@/lib/haptics";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;
type DetailRoute = RouteProp<RootStackParamList, "ActivityDetail">;

const PHASE_LABELS: Record<string, string> = {
  draft: "草稿",
  pending_review: "待审核",
  rejected: "未通过",
  cancelled: "已取消",
  archived: "已归档",
  signup_open: "报名中",
  signup_closed: "报名已截止",
  ongoing: "进行中",
  ended: "已结束",
  completed: "已结束",
};

const SIGNUP_LABELS: Record<string, string> = {
  confirmed: "已确认",
  waitlisted: "候补中",
  cancelled: "已取消",
  checked_in: "已签到",
  no_show: "未到场",
};

/**
 * C4 活动详情（对齐 Web /activities/[id]）。
 *
 * 报名 / 取消报名走 `/api/activities/:id/signup`；名额满且允许候补时进候补队列，
 * 取消后服务端按 FIFO 自动补位。签到与发通知只在发起人视图提供。
 */
export function ActivityDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<DetailRoute>();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();

  const [detail, setDetail] = useState<ActivityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [organizerPanel, setOrganizerPanel] = useState<"none" | "notify" | "cancel">("none");

  const activityId = route.params.id;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDetail(await activitiesApi.detail(activityId));
    } catch {
      setError("活动加载失败，可能已被取消或删除。");
    } finally {
      setLoading(false);
    }
  }, [activityId]);

  useEffect(() => {
    void load();
  }, [load]);

  const signup = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await activitiesApi.signup(activityId, {
        idempotencyKey: `app-activity-signup-${activityId}-${Date.now()}`,
      });
      hapticLight();
      toast(
        result.signup.status === "waitlisted"
          ? `名额已满，你已进入候补（第 ${result.signup.waitlistPosition ?? "-"} 位）`
          : "报名成功",
      );
      await load();
    } catch {
      toast("报名失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  }, [activityId, busy, load]);

  const cancelSignup = useCallback(async () => {
    if (busy) return;
    const ok = await confirm({
      title: "取消报名",
      message: "取消后名额会释放给候补同学，确定取消吗？",
      confirmLabel: "取消报名",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await activitiesApi.cancelSignup(activityId);
      hapticLight();
      toast("已取消报名");
      await load();
    } catch {
      toast("取消失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  }, [activityId, busy, load]);

  const checkIn = useCallback(
    async (userId: string) => {
      if (busy) return;
      setBusy(true);
      try {
        await activitiesApi.checkIn(activityId, userId);
        hapticLight();
        toast("已签到");
        await load();
      } catch {
        toast("签到失败，请稍后重试");
      } finally {
        setBusy(false);
      }
    },
    [activityId, busy, load],
  );

  const sendAnnouncement = useCallback(async () => {
    const text = announcement.trim();
    if (busy || !text) return;
    setBusy(true);
    try {
      await activitiesApi.postUpdate(activityId, text, "reminder");
      hapticLight();
      toast("通知已发出");
      setAnnouncement("");
      setOrganizerPanel("none");
      await load();
    } catch {
      toast("通知发送失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  }, [activityId, announcement, busy, load]);

  const cancelActivity = useCallback(async () => {
    const reason = cancelReason.trim();
    if (busy || !reason) return;
    const ok = await confirm({
      title: "取消这场活动",
      message: "取消后会通知所有报名同学，且无法恢复。确定取消吗？",
      confirmLabel: "取消活动",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await activitiesApi.cancel(activityId, reason);
      hapticLight();
      toast("活动已取消，并已通知报名同学");
      setCancelReason("");
      setOrganizerPanel("none");
      await load();
    } catch {
      toast("取消失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  }, [activityId, busy, cancelReason, load]);

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <LoadingState label="正在加载活动" />
      </View>
    );
  }

  if (error || !detail) {
    return (
      <View style={[styles.container, styles.center]}>
        <ErrorState message={error ?? "活动不存在。"} onRetry={() => void load()} />
      </View>
    );
  }

  const { activity } = detail;
  const viewerActive =
    detail.viewerSignup &&
    ["confirmed", "waitlisted", "checked_in"].includes(detail.viewerSignup.status);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingHorizontal: spacing.lg,
        paddingTop: spacing.lg,
        paddingBottom: insets.bottom + spacing.xxl,
      }}
    >
      <View style={styles.badgeRow}>
        <View style={[styles.badge, { backgroundColor: colors.brandSoft }]}>
          <Text style={[styles.badgeLabel, { color: colors.brandInk }]}>
            {PHASE_LABELS[detail.phase] ?? detail.phase}
          </Text>
        </View>
        {viewerActive ? (
          <View style={[styles.badge, { backgroundColor: colors.successSoft }]}>
            <Text style={[styles.badgeLabel, { color: colors.success }]}>
              {SIGNUP_LABELS[detail.viewerSignup?.status ?? ""] ?? "已报名"}
            </Text>
          </View>
        ) : null}
      </View>

      <Text style={[styles.title, { color: colors.text }]}>{activity.title}</Text>
      <Text style={[styles.summary, { color: colors.textSecondary }]}>{activity.summary}</Text>

      <View style={[styles.panel, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <InfoRow icon="calendar-outline" label={`${formatDate(activity.startAt)} ${formatTime(activity.startAt)}–${formatTime(activity.endAt)}`} />
        <InfoRow icon="location-outline" label={[activity.locationName, detail.locationDetail].filter(Boolean).join(" · ") || "地点待定"} />
        <InfoRow
          icon="people-outline"
          label={`已报名 ${detail.signupCount}${activity.capacity ? `/${activity.capacity}` : ""} 人${detail.waitlistCount ? `，候补 ${detail.waitlistCount} 人` : ""}`}
        />
        {activity.requireVerified ? <InfoRow icon="shield-checkmark-outline" label="需要校园认证" /> : null}
        {detail.organizer ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              hapticSelection();
              navigation.navigate("Profile", {
                userId: detail.organizer!.userId,
                nickname: detail.organizer!.nickname,
              });
            }}
            style={styles.row}
          >
            <AppIcon name="person-outline" size={15} color={colors.textSecondary} />
            <Text style={[styles.rowLabel, { color: colors.brand }]}>
              发起人 {detail.organizer.nickname}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {activity.body ? (
        <View style={[styles.panel, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={[styles.body, { color: colors.text }]}>{activity.body}</Text>
        </View>
      ) : null}

      {detail.canSignup ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void signup()}
          style={({ pressed }) => [
            styles.primaryButton,
            { backgroundColor: colors.brand },
            (pressed || busy) && styles.pressed,
          ]}
        >
          {busy ? (
            <ActivityIndicator color={colors.textInverse} />
          ) : (
            <Text style={[styles.primaryLabel, { color: colors.textInverse }]}>
              {activity.capacity && detail.signupCount >= activity.capacity ? "加入候补" : "报名参加"}
            </Text>
          )}
        </Pressable>
      ) : viewerActive ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void cancelSignup()}
          style={({ pressed }) => [
            styles.secondaryButton,
            { borderColor: colors.border, backgroundColor: colors.surface },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.secondaryLabel, { color: colors.danger }]}>取消报名</Text>
        </Pressable>
      ) : (
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          {detail.phase === "signup_closed"
            ? "报名已截止。"
            : detail.phase === "pending_review"
              ? "活动正在审核中，通过后开放报名。"
              : "当前不可报名。"}
        </Text>
      )}

      {detail.updates.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>活动通知</Text>
          {detail.updates.map((update) => (
            <View
              key={update.id}
              style={[styles.updateCard, { backgroundColor: colors.surfaceMuted }]}
            >
              <Text style={[styles.updateTime, { color: colors.textSecondary }]}>
                {formatDate(update.createdAt)} {formatTime(update.createdAt)}
              </Text>
              <Text style={[styles.updateBody, { color: colors.text }]}>{update.body}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {detail.canManage ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>发起人工具</Text>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            报名名单与签到由发起人操作；下面是已确认的报名者，点「签到」即可核销。
          </Text>
          {detail.canManage ? <RosterCheckIn activityId={activityId} onCheckIn={checkIn} busy={busy} /> : null}

          {activity.status === "published" ? (
            <View style={styles.organizerActions}>
              {organizerPanel === "notify" ? (
                <>
                  <TextInput
                    style={[
                      styles.input,
                      { borderColor: colors.border, backgroundColor: colors.surface, color: colors.text },
                    ]}
                    accessibilityLabel="活动通知内容"
                    multiline
                    maxLength={1000}
                    placeholder="给报名同学发一条通知，例如时间地点变更"
                    placeholderTextColor={colors.textSecondary}
                    value={announcement}
                    onChangeText={setAnnouncement}
                  />
                  <View style={styles.organizerRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="不发通知"
                      disabled={busy}
                      onPress={() => {
                        setOrganizerPanel("none");
                        setAnnouncement("");
                      }}
                      style={[styles.secondaryButton, styles.organizerButton, { borderColor: colors.border, backgroundColor: colors.surface }]}
                    >
                      <Text style={[styles.secondaryLabel, { color: colors.textSecondary }]}>先不发</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="发送通知"
                      accessibilityState={{ disabled: busy || !announcement.trim(), busy }}
                      disabled={busy || !announcement.trim()}
                      onPress={() => void sendAnnouncement()}
                      style={[
                        styles.primaryButton,
                        styles.organizerButton,
                        { backgroundColor: colors.brand },
                        (busy || !announcement.trim()) && styles.pressed,
                      ]}
                    >
                      {busy ? (
                        <ActivityIndicator size="small" color={colors.textInverse} />
                      ) : (
                        <Text style={[styles.primaryLabel, { color: colors.textInverse }]}>发送通知</Text>
                      )}
                    </Pressable>
                  </View>
                </>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="给报名同学发通知"
                  disabled={busy}
                  onPress={() => setOrganizerPanel("notify")}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    { borderColor: colors.border, backgroundColor: colors.surface },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.secondaryLabel, { color: colors.text }]}>给报名同学发通知</Text>
                </Pressable>
              )}

              {organizerPanel === "cancel" ? (
                <>
                  <TextInput
                    style={[
                      styles.input,
                      { borderColor: colors.border, backgroundColor: colors.surface, color: colors.text },
                    ]}
                    accessibilityLabel="取消原因"
                    maxLength={200}
                    placeholder="取消原因，会通知所有报名同学（必填）"
                    placeholderTextColor={colors.textSecondary}
                    value={cancelReason}
                    onChangeText={setCancelReason}
                  />
                  <View style={styles.organizerRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="先不取消"
                      disabled={busy}
                      onPress={() => {
                        setOrganizerPanel("none");
                        setCancelReason("");
                      }}
                      style={[styles.secondaryButton, styles.organizerButton, { borderColor: colors.border, backgroundColor: colors.surface }]}
                    >
                      <Text style={[styles.secondaryLabel, { color: colors.textSecondary }]}>先不取消</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="确认取消这场活动"
                      accessibilityState={{ disabled: busy || !cancelReason.trim(), busy }}
                      disabled={busy || !cancelReason.trim()}
                      onPress={() => void cancelActivity()}
                      style={[
                        styles.secondaryButton,
                        styles.organizerButton,
                        { borderColor: colors.danger, backgroundColor: colors.surface },
                        (busy || !cancelReason.trim()) && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.secondaryLabel, { color: colors.danger }]}>确认取消活动</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="取消这场活动"
                  disabled={busy}
                  onPress={() => setOrganizerPanel("cancel")}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    { borderColor: colors.border, backgroundColor: colors.surface },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.secondaryLabel, { color: colors.danger }]}>取消这场活动</Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

/**
 * 发起人签到：只拉名单并在本地渲染「签到」按钮，避免在 App 里再做一套完整后台。
 * 名单接口失败时静默降级（网页版仍可签到）。
 */
function RosterCheckIn({
  activityId,
  onCheckIn,
  busy,
}: {
  activityId: string;
  onCheckIn: (userId: string) => Promise<void>;
  busy: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [roster, setRoster] = useState<Array<{ userId: string; nickname: string; status: string }> | null>(
    null,
  );

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const payload = await activitiesApi.roster(activityId);
        if (!alive) return;
        setRoster(
          (payload.items ?? []).map((item) => ({
            userId: item.userId,
            nickname: item.nickname ?? "同学",
            status: item.status,
          })),
        );
      } catch {
        /* 静默降级：网页版仍可签到 */
      }
    })();
    return () => {
      alive = false;
    };
  }, [activityId]);

  if (!roster || roster.length === 0) return null;
  const handleCheckIn = async (userId: string) => {
    await onCheckIn(userId);
    // 重新拉一次名单：签到失败时本地状态不会被误标成「已签到」。
    try {
      const payload = await activitiesApi.roster(activityId);
      setRoster(
        (payload.items ?? []).map((item) => ({
          userId: item.userId,
          nickname: item.nickname ?? "同学",
          status: item.status,
        })),
      );
    } catch {
      /* 保持旧名单，下一次进入详情会刷新 */
    }
  };
  return (
    <View style={{ gap: spacing.xs }}>
      {roster.map((row) => (
        <View key={row.userId} style={styles.rosterRow}>
          <Text style={[styles.rosterName, { color: colors.text }]}>{row.nickname}</Text>
          {row.status === "checked_in" ? (
            <Text style={[styles.smallButtonLabel, { color: colors.success }]}>已签到</Text>
          ) : row.status === "confirmed" ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleCheckIn(row.userId)}
              style={({ pressed }) => [
                styles.smallButton,
                { borderColor: colors.border },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.smallButtonLabel, { color: colors.brand }]}>签到</Text>
            </Pressable>
          ) : (
            <Text style={[styles.smallButtonLabel, { color: colors.textSecondary }]}>候补</Text>
          )}
        </View>
      ))}
    </View>
  );
}

function InfoRow({ icon, label }: { icon: string; label: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <AppIcon name={icon} size={15} color={colors.textSecondary} />
      <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).format(new Date(value));
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    center: { alignItems: "center", justifyContent: "center" },
    badgeRow: { flexDirection: "row", gap: spacing.xs, flexWrap: "wrap" },
    badge: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
    badgeLabel: { fontSize: fontSize.caption, fontWeight: "600" },
    title: { marginTop: spacing.sm, fontSize: fontSize.h2, fontWeight: "700", lineHeight: lineHeight.h2 },
    summary: { marginTop: spacing.xs, fontSize: fontSize.body, lineHeight: lineHeight.body },
    panel: {
      marginTop: spacing.lg,
      borderRadius: radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    rowLabel: { flex: 1, fontSize: fontSize.footnote, lineHeight: lineHeight.footnote },
    body: { fontSize: fontSize.body, lineHeight: lineHeight.body },
    primaryButton: {
      marginTop: spacing.lg,
      minHeight: 48,
      borderRadius: radius.pill,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryLabel: { fontSize: fontSize.bodyLarge, fontWeight: "600" },
    secondaryButton: {
      marginTop: spacing.lg,
      minHeight: 48,
      borderRadius: radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryLabel: { fontSize: fontSize.bodyLarge, fontWeight: "600" },
    pressed: { opacity: 0.85 },
    hint: { marginTop: spacing.md, fontSize: fontSize.footnote, lineHeight: lineHeight.footnote },
    section: { marginTop: spacing.xl, gap: spacing.sm },
    organizerActions: { marginTop: spacing.md, gap: spacing.sm },
    organizerRow: { flexDirection: "row", gap: spacing.sm },
    organizerButton: { flex: 1, marginTop: 0 },
    input: {
      minHeight: 80,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      fontSize: fontSize.footnote,
      lineHeight: lineHeight.footnote,
      textAlignVertical: "top",
    },
    sectionTitle: { fontSize: fontSize.title, fontWeight: "600" },
    updateCard: { borderRadius: radius.lg, padding: spacing.md, gap: spacing.xxs },
    updateTime: { fontSize: fontSize.caption },
    updateBody: { fontSize: fontSize.footnote, lineHeight: lineHeight.footnote },
    rosterRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    rosterName: { flex: 1, fontSize: fontSize.footnote },
    smallButton: {
      minHeight: 34,
      paddingHorizontal: spacing.md,
      borderRadius: radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      alignItems: "center",
      justifyContent: "center",
    },
    smallButtonLabel: { fontSize: fontSize.footnote, fontWeight: "600" },
  });
}
