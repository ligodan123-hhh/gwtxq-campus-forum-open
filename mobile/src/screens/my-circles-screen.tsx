import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import {
  FlatList,
  Modal,
  ScrollView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { CircleViewModel } from "@/api/types";
import { circlesApi } from "@/api/endpoints";
import { canRemoveCircleMember, circleCapabilities, executeCircleArchiveRequest } from "@/api/normalize";
import { ActionSheet, type ActionSheetItem } from "@/components/action-sheet";
import { confirm, toast } from "@/components/feedback";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { useCircles } from "@/hooks/queries";
import { hapticMedium, hapticSelection } from "@/lib/haptics";
import { resolveMediaUrl } from "@/lib/media";
import { elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * W9 管理我的圈子.
 *
 * Two sections — 我创建的 (viewer.owner) and 我加入的 (viewer.joined) — sourced from
 * `/api/circles`. Leaving a joined circle calls the real DELETE membership
 * endpoint; owner edit, members and archive operations use the server APIs.
 */
export function MyCirclesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const colors = useColors();
  const styles = useStyles();

  const circles = useCircles();
  const [managed, setManaged] = useState<CircleViewModel | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [selectedCircle, setSelectedCircle] = useState<CircleViewModel | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);

  const all = circles.data ?? [];
  const owned = all.filter((c) => c.viewer?.owner);
  const administered = all.filter(c => !c.viewer.owner && c.viewer.role === "admin");
  const joined = all.filter((c) => !c.viewer?.owner && c.viewer?.role !== "admin" && c.viewer?.joined);

  const openDetail = useCallback(
    (circle: CircleViewModel) => navigation.navigate("CircleDetail", { slug: circle.slug, name: circle.name }),
    [navigation],
  );

  const confirmLeave = useCallback(
    (circle: CircleViewModel) => {
      hapticMedium();
      void confirm({
        title: "退出圈子",
        message: `确定退出圈子「${circle.name}」吗？退出后将不再接收它的更新。`,
        confirmLabel: "退出",
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        circlesApi
          .leave(circle.slug)
          .then(async () => {
            await queryClient.cancelQueries({ queryKey: ["circle-members", circle.slug] });
            queryClient.removeQueries({ queryKey: ["circle-members", circle.slug] });
            queryClient.removeQueries({ queryKey: ["circle-members-permission", circle.slug] });
            await queryClient.cancelQueries({ queryKey: ["circle", circle.slug] });
            queryClient.setQueryData<CircleViewModel>(["circle", circle.slug], (previous: CircleViewModel | undefined) => previous ? { ...previous, viewer: { ...previous.viewer, joined: false, role: null } } : previous);
            void queryClient.invalidateQueries({ queryKey: ["circle", circle.slug] });
            void queryClient.invalidateQueries({ queryKey: ["circle-posts", circle.slug] });
            void queryClient.invalidateQueries({ queryKey: ["circles"] });
            toast("已退出圈子", "success");
          })
          .catch((e) => toast(e instanceof Error ? e.message : "退出失败，请稍后再试。", "error"));
      });
    },
    [queryClient],
  );

  const manageOwner = useCallback((circle: CircleViewModel) => {
    hapticSelection();
    setManaged(circle);
  }, []);

  const sheetItems: ActionSheetItem[] = managed
    ? circleCapabilities(managed).active ? [
        {
          key: "edit",
          label: "编辑圈子资料",
          description: "在 App 内编辑圈子名称与简介",
          icon: "create-outline",
          onSelect: () => { setSelectedCircle(managed); setManaged(null); setEditOpen(true); },
        },
        {
          key: "members",
          label: "成员管理",
          description: "查看成员与移除成员",
          icon: "people-outline",
          onSelect: () => { setSelectedCircle(managed); setManaged(null); setMembersOpen(true); },
        },
        ...(managed.viewer.owner ? [{
          key: "archive",
          label: "关闭圈子",
          description: "归档保留历史记录；需要恢复时联系平台",
          icon: "archive-outline",
          danger: true,
          onSelect: () => { setSelectedCircle(managed); setManaged(null); setArchiveOpen(true); },
        }] : []),
      ] : []
    : [];

  const renderSection = (title: string, list: CircleViewModel[], canLeave: boolean) => {
    if (list.length === 0) return null;
    return (
      <View key={title}>
        <Text style={styles.sectionLabel}>{title} · {list.length}</Text>
        {list.map((c) => (
          <CircleRow
            key={c.id}
            circle={c}
            canLeave={canLeave}
            onOpen={() => openDetail(c)}
            onLeave={() => confirmLeave(c)}
            onManage={() => manageOwner(c)}
          />
        ))}
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {circles.isLoading ? (
        <LoadingState label="正在加载圈子" />
      ) : circles.error ? (
        <ErrorState
          message={(circles.error as Error).message}
          onRetry={() => void circles.refetch()}
        />
      ) : owned.length === 0 && administered.length === 0 && joined.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="还没有加入圈子"
          description="去圈子门面看看，加入一个你感兴趣的校园圈子。"
          actionLabel="去发现圈子"
          onAction={() => navigation.getParent()?.goBack()}
        />
      ) : (
        <FlatList
          data={[]}
          renderItem={null}
          ListHeaderComponent={
            <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
              {renderSection("我创建的", owned, false)}
              {renderSection("我管理的", administered, true)}
              {renderSection("我加入的", joined, true)}
              <View style={{ height: insets.bottom + spacing.xxl }} />
            </View>
          }
        />
      )}

      <ActionSheet
        visible={managed !== null}
        onClose={() => setManaged(null)}
        title={managed?.name}
        items={sheetItems}
      />
      {selectedCircle ? <EditCircleSheet key={selectedCircle.id} circle={selectedCircle} onClose={() => setEditOpen(false)} visible={editOpen} /> : null}
      {selectedCircle ? <MembersSheet key={selectedCircle.id} circle={selectedCircle} onClose={() => setMembersOpen(false)} visible={membersOpen} /> : null}
      {selectedCircle ? <ArchiveCircleSheet circle={selectedCircle} visible={archiveOpen} onClose={() => setArchiveOpen(false)} /> : null}
    </View>
  );
}

function ArchiveCircleSheet({ circle, visible, onClose }: { circle: CircleViewModel; visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const archive = async () => {
    if (busy) return;
    if (reason.trim().length < 4) { setError("请填写至少 4 个字的关闭原因。"); return; }
    if (!await confirm({ title: "关闭圈子", message: `「${circle.name}」将归档并停止新的活动，历史内容保留，需要恢复时联系平台。`, confirmLabel: "确认关闭", danger: true })) return;
    setBusy(true); setError("");
    try {
      const archived = await executeCircleArchiveRequest(circle, () => circlesApi.dissolve(circle.slug, reason));
      await Promise.all([["circle", circle.slug], ["circles"], ["circle-members", circle.slug], ["me", "management"]].map(queryKey => client.cancelQueries({ queryKey })));
      client.setQueryData<CircleViewModel>(["circle", circle.slug], (previous: CircleViewModel | undefined) => ({ ...(previous ?? archived), lifecycleStatus: "archived" }));
      client.setQueryData<CircleViewModel[]>(["circles"], (previous: CircleViewModel[] | undefined) => previous?.map(item => item.id === archived.id ? { ...item, lifecycleStatus: "archived" } : item));
      client.removeQueries({ queryKey: ["circle-members", circle.slug] });
      client.removeQueries({ queryKey: ["circle-members-permission", circle.slug] });
      client.removeQueries({ queryKey: ["me", "management"] });
      for (const queryKey of [["circles"], ["circle", circle.slug], ["circle-posts", circle.slug], ["me", "management"], ["conversations"], ["notifications"], ["unread"]]) void client.invalidateQueries({ queryKey });
      onClose(); toast("圈子已关闭，历史记录已保留。", "success");
    } catch (e) { setError(e instanceof Error ? e.message : "关闭失败，请重试。"); }
    finally { setBusy(false); }
  };
  const close = () => { if (!busy) onClose(); };
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
    <View style={{ flex: 1, justifyContent: "flex-end" }}>
      <Pressable accessibilityLabel="关闭归档表单" onPress={close} style={{ ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,.4)" }} />
      <View style={{ backgroundColor: colors.surface, padding: spacing.lg, paddingBottom: Math.max(insets.bottom, spacing.lg), gap: spacing.md, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg }}>
        <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>关闭「{circle.name}」</Text>
        <Text style={{ color: colors.textSecondary }}>归档保留历史内容，需要恢复时联系平台。</Text>
        <TextInput accessibilityLabel="圈子关闭原因" value={reason} onChangeText={setReason} placeholder="关闭原因（至少4字）" placeholderTextColor={colors.textTertiary} maxLength={500} multiline style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, color: colors.text, minHeight: 70 }} />
        {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void archive()} style={{ minHeight: 44, alignItems: "center", justifyContent: "center", backgroundColor: colors.danger, borderRadius: radius.md }}><Text style={{ color: colors.textInverse }}>{busy ? "关闭中…" : "关闭圈子"}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}><Text style={{ color: colors.textSecondary }}>取消</Text></Pressable>
      </View>
    </View>
  </Modal>;
}

function CircleRow({
  circle,
  canLeave,
  onOpen,
  onLeave,
  onManage,
}: {
  circle: CircleViewModel;
  canLeave: boolean;
  onOpen: () => void;
  onLeave: () => void;
  onManage: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const avatar = resolveMediaUrl(circle.avatarUrl);

  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
    >
      {avatar ? (
        <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" transition={150} cachePolicy="memory-disk" />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback]}>
          <Text style={styles.avatarInitials}>{circle.name.slice(0, 1)}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>{circle.name}</Text>
          {circle.official ? (
            <View style={styles.officialPill}>
              <Text style={styles.officialText}>官方</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {circle.stats.members} 成员 · {circle.stats.posts} 帖
        </Text>
      </View>
      {circleCapabilities(circle).canManage && circleCapabilities(circle).active ? (
        <Pressable onPress={onManage} style={styles.manageBtn} accessibilityRole="button" accessibilityLabel={`管理${circle.name}`}>
          <Text style={styles.manageText}>管理</Text>
        </Pressable>
      ) : null}
      {canLeave ? (
        <Pressable onPress={onLeave} style={styles.leaveBtn} accessibilityRole="button">
          <Text style={styles.leaveText}>退出</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function EditCircleSheet({ circle, visible, onClose }: { circle: CircleViewModel; visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [name, setName] = useState(circle.name);
  const [desc, setDesc] = useState(circle.description ?? "");
  const [busy, setBusy] = useState(false);
  const save = () => {
    if (!name.trim()) return toast("名称不能为空", "error");
    setBusy(true);
    circlesApi.update(circle.slug, { name: name.trim(), description: desc.trim() })
      .then(() => { void queryClient.invalidateQueries({ queryKey: ["circles"] }); void queryClient.invalidateQueries({ queryKey: ["circle", circle.slug] }); toast("已保存", "success"); onClose(); })
      .catch((e) => toast(e instanceof Error ? e.message : "保存失败", "error"))
      .finally(() => setBusy(false));
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }} onPress={onClose}>
        <Pressable style={{ backgroundColor: colors.surface, padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16, gap: 10 }} onPress={() => undefined}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>编辑圈子资料</Text>
          <TextInput value={name} onChangeText={setName} placeholder="圈子名称" placeholderTextColor={colors.textTertiary}
            style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, color: colors.text, backgroundColor: colors.surfaceMuted }} />
          <TextInput value={desc} onChangeText={setDesc} placeholder="圈子简介" placeholderTextColor={colors.textTertiary} multiline
            style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, color: colors.text, backgroundColor: colors.surfaceMuted, height: 80 }} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable onPress={onClose} style={{ flex: 1, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ color: colors.textSecondary }}>取消</Text>
            </Pressable>
            <Pressable onPress={save} disabled={busy} style={{ flex: 1, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.brand, opacity: busy ? 0.6 : 1 }}>
              <Text style={{ color: "#fff", fontWeight: "700" }}>{busy ? "保存中…" : "保存"}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function MembersSheet({ circle, visible, onClose }: { circle: CircleViewModel; visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [items, setItems] = useState<{ userId: string; nickname: string; role: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => {
    setLoading(true); setError("");
    circlesApi.listMembers(circle.slug).then(setItems).catch(e => setError(e instanceof Error ? e.message : "加载失败")).finally(() => setLoading(false));
  };
  useEffect(() => {
    if (!visible) return;
    load();
  }, [visible, circle.slug]);
  const remove = (m: { userId: string; nickname: string }) => {
    void confirm({ title: "移除成员", message: `确定将「${m.nickname}」移出圈子吗？`, confirmLabel: "移除", danger: true })
      .then((ok) => {
        if (!ok) return;
        setBusy(true);
        circlesApi.removeMember(circle.slug, m.userId)
          .then(() => { setItems((arr) => arr.filter((x) => x.userId !== m.userId)); void queryClient.invalidateQueries({ queryKey: ["circles"] }); void queryClient.invalidateQueries({ queryKey: ["circle", circle.slug] }); void queryClient.invalidateQueries({ queryKey: ["circle-members", circle.slug] }); void queryClient.invalidateQueries({ queryKey: ["conversations"] }); toast("已移除", "success"); })
          .catch((e) => toast(e instanceof Error ? e.message : "操作失败", "error")).finally(() => setBusy(false));
      });
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }} onPress={onClose}>
        <Pressable style={{ backgroundColor: colors.surface, padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: "70%" }} onPress={() => undefined}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>成员管理 · {circle.name}</Text>
          {loading ? (
            <Text style={{ color: colors.textSecondary, padding: 16 }}>加载中…</Text>
          ) : error ? <ErrorState message={error} onRetry={load} /> : items.length === 0 ? <Text style={{ color: colors.textSecondary }}>暂无成员</Text> : (
            <ScrollView>{items.map((m) => (
              <View key={m.userId} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }}>
                <Text style={{ flex: 1, color: colors.text }}>{m.nickname}{m.role === "owner" ? " · 圈主" : m.role === "admin" ? " · 管理员" : ""}</Text>
                {canRemoveCircleMember(circle, m.role) ? (
                  <Pressable onPress={() => remove(m)} disabled={busy} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.dangerSoft }}>
                    <Text style={{ color: colors.danger, fontSize: 12, fontWeight: "700" }}>移除</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}</ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    sectionLabel: {
      fontSize: fontSize.footnote,
      fontWeight: "700",
      color: colors.textSecondary,
      marginTop: spacing.md,
      marginBottom: spacing.sm,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      marginBottom: spacing.sm + 2,
      ...elevation.cardSm,
    },
    rowPressed: { opacity: 0.9 },
    avatar: { width: 46, height: 46, borderRadius: 14, backgroundColor: colors.skeleton },
    avatarFallback: { alignItems: "center", justifyContent: "center" },
    avatarInitials: { fontSize: fontSize.title, fontWeight: "800", color: colors.brand },
    nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    name: { fontSize: fontSize.body, fontWeight: "700", color: colors.text, flexShrink: 1 },
    officialPill: {
      backgroundColor: colors.brandSoft,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: radius.sm,
    },
    officialText: { fontSize: fontSize.badge, fontWeight: "700", color: colors.brandInk },
    meta: { marginTop: 2, fontSize: fontSize.caption, color: colors.textTertiary },
    leaveBtn: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.dangerSoft,
    },
    leaveText: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.danger },
    manageBtn: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.brandSoft,
    },
    manageText: { fontSize: fontSize.footnote, fontWeight: "600", color: colors.brandInk },
  });
}
