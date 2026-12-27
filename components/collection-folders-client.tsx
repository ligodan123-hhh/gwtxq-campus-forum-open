"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bookmark, Check, Folder, Pencil, Plus, Trash2 } from "lucide-react";

import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMockStore } from "@/hooks/use-mock-store";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { CollectionFolderViewModel, CollectionFoldersViewModel } from "@/lib/collections";
import type { ServerFeedItem } from "@/lib/community/types";
import { getSavedFeedItems } from "@/lib/mock-store";
import { cn } from "@/lib/utils";
import { isFeaturePublic } from "@/lib/platform-features";

const MOCK_FOLDER_KEY = "gdufs-collection-folders-v1";

type FolderMutation =
  | { action: "create"; name: string }
  | { action: "rename"; folderId: string; name: string }
  | { action: "delete"; folderId: string }
  | { action: "assign"; folderId: string; postId: string; assigned: boolean };

type SavedItem = { id: string; title: string; summary: string };

function newMockFolder(name: string, position: number): CollectionFolderViewModel {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), name, position, postIds: [], createdAt: now, updatedAt: now };
}

export function CollectionFoldersClient() {
  const databaseBackend = useDatabaseBackend();
  const bootstrap = useAppBootstrap();
  const premiumPublic = isFeaturePublic(
    bootstrap.data?.features,
    "personalPremium",
  );
  const queryClient = useQueryClient();
  const { state } = useMockStore();
  const [mockFolders, setMockFolders] = useState<CollectionFolderViewModel[]>([]);
  const [newName, setNewName] = useState("");
  const [activeFolderId, setActiveFolderId] = useState("all");
  const [selectedPost, setSelectedPost] = useState<SavedItem | null>(null);
  const [editingFolder, setEditingFolder] = useState<CollectionFolderViewModel | null>(null);
  const [editingName, setEditingName] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (databaseBackend) return;
    try {
      setMockFolders(JSON.parse(localStorage.getItem(MOCK_FOLDER_KEY) ?? "[]") as CollectionFolderViewModel[]);
    } catch {
      setMockFolders([]);
    }
  }, [databaseBackend]);

  const foldersQuery = useQuery({
    queryKey: ["me", "collection-folders"],
    queryFn: () => apiRequest<CollectionFoldersViewModel>("/api/me/collection-folders"),
    enabled: databaseBackend,
  });
  const savedQuery = useQuery({
    queryKey: ["me", "saved", "collection-folders"],
    queryFn: () => apiRequest<ServerFeedItem[]>("/api/me/saved"),
    enabled: databaseBackend,
  });
  const mutation = useMutation({
    mutationFn: (input: FolderMutation) =>
      apiRequest<CollectionFoldersViewModel>("/api/me/collection-folders", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(["me", "collection-folders"], data);
      setNotice("收藏整理已保存。");
    },
    onError: (error) =>
      setNotice(error instanceof ApiClientError ? error.message : "收藏整理失败，请重试。"),
  });

  const folders = databaseBackend ? foldersQuery.data?.items ?? [] : mockFolders;
  const limit = databaseBackend ? foldersQuery.data?.limit ?? 5 : 5;
  const membershipTier = databaseBackend ? foldersQuery.data?.membershipTier ?? "free" : "free";
  const savedItems: SavedItem[] = databaseBackend
    ? (savedQuery.data ?? []).map((item) => ({ id: item.id, title: item.title, summary: item.summary }))
    : getSavedFeedItems(state, state.profile.id).map((item) => ({ id: item.detailId, title: item.title, summary: item.excerpt || item.summaryMeta || "" }));

  function persistMock(next: CollectionFolderViewModel[]) {
    setMockFolders(next);
    localStorage.setItem(MOCK_FOLDER_KEY, JSON.stringify(next));
    setNotice("收藏整理已保存到当前浏览器。");
  }

  async function applyMutation(input: FolderMutation) {
    setNotice("");
    if (databaseBackend) {
      await mutation.mutateAsync(input);
      return;
    }
    const now = new Date().toISOString();
    if (input.action === "create") {
      if (folders.length >= limit) {
        setNotice(`免费用户最多可创建 ${limit} 个收藏夹。`);
        return;
      }
      if (folders.some((folder) => folder.name === input.name)) {
        setNotice("已经有同名文件夹。");
        return;
      }
      persistMock([...folders, newMockFolder(input.name, folders.length)]);
    } else if (input.action === "rename") {
      persistMock(folders.map((folder) => folder.id === input.folderId ? { ...folder, name: input.name, updatedAt: now } : folder));
    } else if (input.action === "delete") {
      persistMock(folders.filter((folder) => folder.id !== input.folderId));
    } else {
      persistMock(folders.map((folder) => folder.id === input.folderId ? {
        ...folder,
        postIds: input.assigned
          ? [...new Set([...folder.postIds, input.postId])]
          : folder.postIds.filter((id) => id !== input.postId),
        updatedAt: now,
      } : folder));
    }
  }

  const visibleItems = useMemo(() => {
    if (activeFolderId === "all") return savedItems;
    const ids = new Set(folders.find((folder) => folder.id === activeFolderId)?.postIds ?? []);
    return savedItems.filter((item) => ids.has(item.id));
  }, [activeFolderId, folders, savedItems]);

  return (
    <main className="min-h-dvh bg-background pb-24">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/92 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[720px] items-center gap-3">
          <Button asChild variant="ghost" size="icon" className="size-11 rounded-full"><Link href="/me" aria-label="返回个人主页"><ArrowLeft className="size-5" /></Link></Button>
          <div className="min-w-0 flex-1"><h1 className="font-black">收藏夹</h1><p className="text-xs text-muted-foreground">已用 {folders.length}/{limit} · {membershipTier.toUpperCase()}</p></div>
          {premiumPublic ? <Button asChild variant="outline" className="min-h-11 rounded-[13px]"><Link href="/me/premium">提升容量</Link></Button> : null}
        </div>
      </header>
      <div className="mx-auto grid max-w-[720px] gap-4 px-4 pt-4">
        <section className="theme-card rounded-[20px] p-4">
          <div className="flex gap-2"><Input value={newName} maxLength={30} placeholder="新建文件夹，例如：求职资料" onChange={(event) => setNewName(event.target.value)} /><Button type="button" className="min-h-11 shrink-0 rounded-[13px]" disabled={!newName.trim() || folders.length >= limit || mutation.isPending} onClick={() => { const name = newName.trim(); setNewName(""); void applyMutation({ action: "create", name }); }}><Plus className="size-4" />新建</Button></div>
          {folders.length >= limit ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">当前额度已用完，已有文件夹仍可继续整理内容。</p> : null}
        </section>
        <nav className="no-scrollbar flex gap-2 overflow-x-auto pb-1" aria-label="收藏夹筛选">
          <button type="button" className={cn("min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold", activeFolderId === "all" ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground")} onClick={() => setActiveFolderId("all")}>全部收藏 · {savedItems.length}</button>
          {folders.map((folder) => <div key={folder.id} className={cn("flex min-h-11 shrink-0 items-center rounded-full", activeFolderId === folder.id ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground")}><button type="button" className="min-h-11 pl-4 pr-2 text-sm font-semibold" onClick={() => setActiveFolderId(folder.id)}>{folder.name} · {folder.postIds.length}</button><button type="button" aria-label={`管理${folder.name}`} className="grid size-11 place-items-center rounded-full" onClick={() => { setEditingFolder(folder); setEditingName(folder.name); }}><Pencil className="size-3.5" /></button></div>)}
        </nav>
        <section className="grid gap-3">
          {visibleItems.map((item) => (
            <article key={item.id} className="theme-card flex min-w-0 items-start gap-3 rounded-[18px] p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-primary/10 text-primary"><Bookmark className="size-4.5" /></span>
              <Link href={`/posts/${encodeURIComponent(item.id)}`} className="min-w-0 flex-1"><h2 className="line-clamp-2 text-sm font-bold">{item.title}</h2><p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{item.summary || "点击查看内容详情"}</p></Link>
              <Button type="button" variant="outline" size="sm" className="min-h-11 shrink-0 rounded-[12px]" onClick={() => setSelectedPost(item)}><Folder className="size-4" />整理</Button>
            </article>
          ))}
          {!visibleItems.length ? <div className="theme-card rounded-[20px] p-8 text-center"><Folder className="mx-auto size-8 text-muted-foreground" /><p className="mt-3 font-bold">这个收藏夹还是空的</p><p className="mt-1 text-sm text-muted-foreground">先收藏内容，再整理到这里。</p></div> : null}
        </section>
        {notice ? <p role="status" className="rounded-[13px] bg-primary/10 px-3 py-2 text-sm text-primary">{notice}</p> : null}
      </div>

      <MockSheet open={Boolean(selectedPost)} title="整理到文件夹" description={selectedPost?.title ?? ""} surface="solid" onClose={() => setSelectedPost(null)}>
        <div className="grid gap-2">
          {folders.map((folder) => {
            const assigned = selectedPost ? folder.postIds.includes(selectedPost.id) : false;
            return <button key={folder.id} type="button" className={cn("flex min-h-12 items-center gap-3 rounded-[14px] border px-3 text-left", assigned ? "border-primary bg-primary/8 text-primary" : "border-border bg-card")} onClick={() => selectedPost && void applyMutation({ action: "assign", folderId: folder.id, postId: selectedPost.id, assigned: !assigned })}><Folder className="size-4" /><span className="min-w-0 flex-1 truncate text-sm font-semibold">{folder.name}</span>{assigned ? <Check className="size-4" /> : null}</button>;
          })}
          {!folders.length ? <p className="py-6 text-center text-sm text-muted-foreground">请先新建一个收藏夹。</p> : null}
        </div>
      </MockSheet>

      <MockSheet open={Boolean(editingFolder)} title="管理文件夹" description="修改名称不会影响已整理的内容。" surface="solid" onClose={() => setEditingFolder(null)}>
        <div className="grid gap-3"><Input value={editingName} maxLength={30} onChange={(event) => setEditingName(event.target.value)} /><Button type="button" className="min-h-12 rounded-[14px]" disabled={!editingName.trim() || mutation.isPending} onClick={() => { if (!editingFolder) return; void applyMutation({ action: "rename", folderId: editingFolder.id, name: editingName.trim() }).then(() => setEditingFolder(null)); }}>保存名称</Button><Button type="button" variant="destructive" className="min-h-12 rounded-[14px]" onClick={() => setDeleteOpen(true)}><Trash2 className="size-4" />删除文件夹</Button></div>
      </MockSheet>
      <MockDialog open={deleteOpen} title="删除这个收藏夹？" description="只删除整理关系，不会取消收藏，也不会删除原内容。" onClose={() => setDeleteOpen(false)} actions={<><Button type="button" variant="outline" onClick={() => setDeleteOpen(false)}>取消</Button><Button type="button" variant="destructive" onClick={() => { if (!editingFolder) return; void applyMutation({ action: "delete", folderId: editingFolder.id }).then(() => { if (activeFolderId === editingFolder.id) setActiveFolderId("all"); setDeleteOpen(false); setEditingFolder(null); }); }}>确认删除</Button></>} />
    </main>
  );
}
