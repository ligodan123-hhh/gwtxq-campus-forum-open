import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { ContentViewModel } from "@/api/types";
import type { CollectionFolder } from "@/api/endpoints";
import { PostCard } from "@/components/post-card";
import { collectionFoldersApi } from "@/api/endpoints";
import { ActionSheet, type ActionSheetItem } from "@/components/action-sheet";
import { confirm } from "@/components/feedback";
import { Modal, TextInput } from "react-native";
import { toast } from "@/components/feedback";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { useCollection, useToggleSave } from "@/hooks/queries";
import { hapticLight } from "@/lib/haptics";
import { contentKindLabel } from "@/theme/accent";
import { elevation, fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;
type CollectionsRoute = RouteProp<RootStackParamList, "Collections">;

const TABS = [
  { key: "saved", label: "收藏" },
  { key: "liked", label: "赞过" },
] as const;
type KindTab = (typeof TABS)[number]["key"];

/** Filter chips. "all" shows everything; the rest map to the post `kind`. */
const FILTERS: Array<{ key: string; label: string }> = [
  { key: "all", label: "全部" },
  { key: "daily", label: "日常" },
  { key: "market", label: "闲置" },
  { key: "buddy", label: "搭子" },
  { key: "errand", label: "互助" },
  { key: "skills", label: "技能" },
  { key: "lost", label: "失物" },
  { key: "treehole", label: "树洞" },
];

/**
 * W9 收藏与专辑.
 *
 * 收藏 / 赞过 two tabs, a content-kind filter row, and un-save on tap. The
 * 收藏专辑：调 /api/me/collection-folders 真实接口，支持列表与新建。
 */
export function CollectionsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { params } = useRoute<CollectionsRoute>();
  const styles = useStyles();
  const colors = useColors();
  const [kind, setKind] = useState<KindTab>(params?.kind ?? "saved");
  const [filter, setFilter] = useState("all");
  const [selectedFolder, setSelectedFolder] = useState<CollectionFolder | null>(null);
  const [folders, setFolders] = useState<CollectionFolder[]>([]);
  const [moveTarget, setMoveTarget] = useState<ContentViewModel | null>(null);

  const collection = useCollection(kind);
  const allPosts = collection.data ?? [];

  useEffect(() => {
    collectionFoldersApi.list().then(setFolders).catch(() => undefined);
  }, []);

  const posts = useMemo(() => {
    let list = filter === "all" ? allPosts : allPosts.filter((p) => p.kind === filter);
    const pids = selectedFolder?.postIds;
    if (pids?.length) list = list.filter((p) => pids.includes(p.contentId));
    return list;
  }, [allPosts, filter, selectedFolder]);

  const openPost = useCallback(
    (post: ContentViewModel) =>
      navigation.navigate("PostDetail", { postId: post.contentId, preview: post }),
    [navigation],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ContentViewModel>) => (
      <SaveableRow post={item} onPress={() => openPost(item)} onLongPress={() => setMoveTarget(item)} />
    ),
    [openPost],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* tabs */}
      <View style={styles.tabs}>
        {TABS.map((item) => {
          const active = item.key === kind;
          return (
            <Pressable
              key={item.key}
              onPress={() => {
                hapticLight();
                setKind(item.key);
                setFilter("all");
              }}
              style={styles.tabButton}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.label}</Text>
              {active ? <View style={styles.tabIndicator} /> : null}
            </Pressable>
          );
        })}
      </View>

      {/* kind filter */}
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipBar}
        data={FILTERS}
        keyExtractor={(f) => f.key}
        contentContainerStyle={styles.filterRow}
        renderItem={({ item }) => {
          const active = filter === item.key;
          return (
            <Pressable
              onPress={() => {
                hapticLight();
                setFilter(item.key);
              }}
              style={[styles.filterChip, active && styles.filterChipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        }}
      />

      {collection.isLoading ? (
        <LoadingState />
      ) : collection.error ? (
        <ErrorState
          message={(collection.error as Error).message}
          onRetry={() => void collection.refetch()}
        />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item.feedId}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            kind === "saved" ? (
              <FoldersHeader folders={folders} selected={selectedFolder} onSelect={setSelectedFolder} onChange={() => collectionFoldersApi.list().then(setFolders).catch(() => undefined)} />
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              icon={kind === "saved" ? "bookmark-outline" : "heart-outline"}
              title={filter === "all" ? "还没有收藏" : `没有${contentKindLabel(filter)}类收藏`}
              description={
                kind === "saved"
                  ? "看到喜欢的帖子，点一下收藏，方便以后回看。"
                  : "你赞过的帖子会出现在这里。"
              }
            />
          }
        />
      )}

      <MoveSheet
        post={moveTarget}
        folders={folders}
        onClose={() => setMoveTarget(null)}
        onDone={() => {
          setMoveTarget(null);
          collectionFoldersApi.list().then(setFolders).catch(() => undefined);
          void collection.refetch();
        }}
      />
    </View>
  );
}

function FoldersHeader({ folders, selected, onSelect, onChange }: {
  folders: CollectionFolder[];
  selected: CollectionFolder | null;
  onSelect: (f: CollectionFolder | null) => void;
  onChange: () => void;
}) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ id: string; name: string } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [newName, setNewName] = useState("");

  const create = () => {
    setBusy(true);
    collectionFoldersApi
      .create(`新专辑 ${folders.length + 1}`)
      .then(() => { toast("专辑已创建", "success"); onChange(); })
      .catch((e) => toast(e instanceof Error ? e.message : "创建失败", "error"))
      .finally(() => setBusy(false));
  };

  const doRename = () => {
    if (!renaming || !newName.trim()) return;
    collectionFoldersApi.rename(renaming.id, newName.trim())
      .then(() => { toast("已重命名", "success"); setRenaming(null); onChange(); })
      .catch((e) => toast(e instanceof Error ? e.message : "重命名失败", "error"));
  };

  const doDelete = (f: { id: string; name: string }) => {
    void confirm({ title: "删除专辑", message: `确定删除专辑「${f.name}」吗？收藏内容不会被删除。`, confirmLabel: "删除", danger: true })
      .then((ok) => {
        if (!ok) return;
        collectionFoldersApi.remove(f.id)
          .then(() => { toast("专辑已删除", "success"); onChange(); })
          .catch((e) => toast(e instanceof Error ? e.message : "删除失败", "error"));
      });
  };

  const items: ActionSheetItem[] = menu ? [
    { key: "rename", label: "重命名", icon: "create-outline", onSelect: () => { setMenu(null); setNewName(menu.name); setRenaming(menu); } },
    { key: "delete", label: "删除专辑", icon: "trash-outline", danger: true, onSelect: () => { setMenu(null); doDelete(menu); } },
  ] : [];

  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 12 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>收藏专辑</Text>
        <Pressable onPress={create} disabled={busy} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.brandSoft, opacity: busy ? 0.6 : 1 }}>
          <Text style={{ color: colors.brand, fontSize: 12, fontWeight: "700" }}>{busy ? "创建中…" : "+ 新建专辑"}</Text>
        </Pressable>
      </View>
      {folders.length === 0 ? (
        <Text style={{ fontSize: 12, color: colors.textTertiary, marginTop: 8 }}>
          还没有专辑，点右上角新建一个，把收藏按主题整理。
        </Text>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
          {folders.map((f) => (
            <Pressable key={f.id} onPress={() => onSelect(selected?.id === f.id ? null : f)} onLongPress={() => setMenu(f)}
              style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: selected?.id === f.id ? colors.brandSoft : colors.surfaceMuted }}>
              <Text style={{ fontSize: 12, color: selected?.id === f.id ? colors.brand : colors.text }}>{f.name} · {f.count}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <ActionSheet visible={menu !== null} onClose={() => setMenu(null)} title={menu?.name} items={items} />
      <Modal visible={renaming !== null} transparent animationType="slide" onRequestClose={() => setRenaming(null)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }} onPress={() => setRenaming(null)}>
          <Pressable style={{ backgroundColor: colors.surface, padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16, gap: 10 }} onPress={() => undefined}>
            <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>重命名专辑</Text>
            <TextInput value={newName} onChangeText={setNewName} placeholder="新名称" placeholderTextColor={colors.textTertiary}
              style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, color: colors.text, backgroundColor: colors.surfaceMuted }} />
            <Pressable onPress={doRename} style={{ height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.brand }}>
              <Text style={{ color: "#fff", fontWeight: "700" }}>保存</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function SaveableRow({ post, onPress, onLongPress }: { post: ContentViewModel; onPress: () => void; onLongPress?: () => void }) {
  const save = useToggleSave(post.contentId);

  const onToggleSave = useCallback(
    (p: ContentViewModel) => {
      hapticLight();
      save.mutate(!p.interaction.saved, {
        onError: () => toast("操作失败，请稍后再试。", "error"),
      });
    },
    [save],
  );

  const colors = useColors();
  return (
    <View>
      <PostCard post={post} onPress={onPress} onToggleSave={onToggleSave} />
      {onLongPress ? (
        <Pressable
          onPress={onLongPress}
          hitSlop={8}
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            flexDirection: "row",
            alignItems: "center",
            gap: 3,
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 999,
            backgroundColor: "rgba(0,0,0,0.45)",
          }}
        >
          <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>整理</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function MoveSheet({ post, folders, onClose, onDone }: {
  post: ContentViewModel | null;
  folders: CollectionFolder[];
  onClose: () => void;
  onDone: () => void;
}) {
  const items: ActionSheetItem[] = (post
    ? folders.map((f) => ({
        key: f.id,
        label: f.name,
        icon: f.postIds?.includes(post.contentId) ? "checkmark-circle" : "folder-outline",
        onSelect: () => {
          const has = Boolean(f.postIds?.includes(post.contentId));
          collectionFoldersApi.assign(f.id, post.contentId, !has)
            .then(() => { toast(has ? "已移出专辑" : "已归入专辑", "success"); onDone(); })
            .catch((e) => toast(e instanceof Error ? e.message : "操作失败", "error"));
        },
      }))
    : []) as ActionSheetItem[];
  return (
    <ActionSheet
      visible={post !== null}
      onClose={onClose}
      title={post ? "移入专辑" : ""}
      items={items.length ? items : ([] as ActionSheetItem[])}
    />
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    tabs: {
      flexDirection: "row",
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    tabButton: { marginRight: spacing.xl, paddingVertical: spacing.sm, alignItems: "center" },
    tabLabel: { fontSize: fontSize.body, fontWeight: "500", color: colors.textSecondary },
    tabLabelActive: { color: colors.text, fontWeight: "700" },
    tabIndicator: {
      marginTop: spacing.xs,
      height: 3,
      width: 20,
      borderRadius: radius.pill,
      backgroundColor: colors.brand,
    },
    chipBar: { height: 46, flexGrow: 0, flexShrink: 0 },
    filterRow: {
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
    },
    filterChip: {
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    filterChipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
    filterText: { fontSize: fontSize.caption, fontWeight: "600", color: colors.textSecondary },
    filterTextActive: { color: colors.brandInk },
    listContent: { paddingTop: spacing.sm },
    albumNotice: {
      marginHorizontal: spacing.lg - 2,
      marginBottom: spacing.sm + 2,
      padding: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...elevation.cardSm,
    },
    albumTitle: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.text },
    albumBody: {
      marginTop: 3,
      fontSize: fontSize.caption,
      lineHeight: lineHeight.footnote,
      color: colors.textTertiary,
    },
  });
}
