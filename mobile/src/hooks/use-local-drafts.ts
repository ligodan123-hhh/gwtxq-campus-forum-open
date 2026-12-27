import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/auth/auth-context";

/**
 * Local composer drafts (W2 fallback).
 *
 * The server only exposes GET /api/me/drafts — there is no POST / PATCH /
 * DELETE write surface — so W2 persists the composer's in-progress form to
 * AsyncStorage instead. The shape mirrors DraftView (title / body / type) plus
 * the destination and typed extra fields the sheet needs to fully restore a
 * draft. Picked image URIs are NOT persisted: they are local file:// handles
 * that do not survive app restarts, so restoring a draft restores text only.
 */
export type LocalDraftExtra = {
  // 闲置
  price?: string;
  condition?: string;
  campusLocation?: string;
  // 搭子
  time?: string;
  place?: string;
  headcount?: string;
  // 失物
  lostType?: string;
  lostPlace?: string;
  lostTime?: string;
  // 互助
  errandCategory?: string;
  errandPlace?: string;
  errandTime?: string;
  reward?: string;
};

export type LocalDraft = {
  id: string;
  savedAt: number;
  kind: string;
  circleId: string | null;
  circleName: string | null;
  title: string;
  body: string;
  visibility: "public" | "followers" | "private";
  extra: LocalDraftExtra;
};

const STORAGE_KEY = "campus.composer.drafts.v1";
const MAX_DRAFTS = 20;

async function readAll(storageKey: string): Promise<LocalDraft[]> {
  try {
    const raw = await AsyncStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as LocalDraft[]).filter(
      (d) => d && typeof d.id === "string" && typeof d.savedAt === "number",
    );
  } catch {
    return [];
  }
}

async function writeAll(storageKey: string, drafts: LocalDraft[]) {
  await AsyncStorage.setItem(storageKey, JSON.stringify(drafts));
}

export type LocalDraftStore = {
  drafts: LocalDraft[];
  hydrated: boolean;
  /** Upsert a draft (by id when editing one, otherwise create). Returns its id. */
  save: (draft: Omit<LocalDraft, "id" | "savedAt"> & { id?: string }) => Promise<string>;
  remove: (id: string) => Promise<void>;
  clear: () => Promise<void>;
  refresh: () => Promise<void>;
};

/** Reads/writes the local draft list. `drafts` stays sorted newest-first. */
export function useLocalDrafts(): LocalDraftStore {
  const { session } = useAuth();
  const userId = session?.user.id;
  // The old device-wide key has no trustworthy owner. Leave it untouched and
  // never import it into whichever account happens to sign in next.
  const storageKey = userId ? `${STORAGE_KEY}.user.${encodeURIComponent(userId)}` : null;
  const scope = useMemo(() => ({ storageKey }), [storageKey]);
  const currentScope = useRef<typeof scope | null>(scope);
  currentScope.current = scope;
  const [snapshot, setSnapshot] = useState<{
    scope: typeof scope;
    drafts: LocalDraft[];
    hydrated: boolean;
  }>({ scope, drafts: [], hydrated: false });

  const refresh = useCallback(async () => {
    const list = storageKey ? await readAll(storageKey) : [];
    if (currentScope.current !== scope) return;
    list.sort((a, b) => b.savedAt - a.savedAt);
    setSnapshot({ scope, drafts: list, hydrated: true });
  }, [scope, storageKey]);

  useEffect(() => {
    currentScope.current = scope;
    void refresh();
    return () => {
      if (currentScope.current === scope) currentScope.current = null;
    };
  }, [refresh, scope]);

  const save = useCallback<LocalDraftStore["save"]>(async (draft) => {
    if (!storageKey) throw new Error("请登录后保存草稿。");
    const id =
      draft.id ?? `draft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const saved: LocalDraft = {
      id,
      savedAt: Date.now(),
      kind: draft.kind,
      circleId: draft.circleId,
      circleName: draft.circleName,
      title: draft.title,
      body: draft.body,
      visibility: draft.visibility,
      extra: draft.extra,
    };
    const all = await readAll(storageKey);
    const idx = all.findIndex((d) => d.id === id);
    if (idx >= 0) all[idx] = saved;
    else all.unshift(saved);
    all.sort((a, b) => b.savedAt - a.savedAt);
    const trimmed = all.slice(0, MAX_DRAFTS);
    await writeAll(storageKey, trimmed);
    if (currentScope.current === scope) setSnapshot({ scope, drafts: trimmed, hydrated: true });
    return id;
  }, [scope, storageKey]);

  const remove = useCallback(async (id: string) => {
    if (!storageKey) return;
    const all = await readAll(storageKey);
    const next = all.filter((d) => d.id !== id);
    await writeAll(storageKey, next);
    if (currentScope.current === scope) setSnapshot({ scope, drafts: next, hydrated: true });
  }, [scope, storageKey]);

  const clear = useCallback(async () => {
    if (!storageKey) return;
    await writeAll(storageKey, []);
    if (currentScope.current === scope) setSnapshot({ scope, drafts: [], hydrated: true });
  }, [scope, storageKey]);

  // Hide the previous snapshot during the very first render of another user,
  // before effects have a chance to hydrate that user's storage.
  const drafts = snapshot.scope === scope ? snapshot.drafts : [];
  const hydrated = snapshot.scope === scope && snapshot.hydrated;
  return { drafts, hydrated, save, remove, clear, refresh };
}
