import { useEffect, useMemo, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/auth/auth-context";

type ImageIntent = { mediaId: string; idempotencyKey: string };
type RecordState = {
  key: string; attempt: ImageIntent | null; busy: boolean; loaded: boolean;
  revision: number; listeners: Set<() => void>; loading?: Promise<void>; error?: string;
};
const records = new Map<string, RecordState>();
const notify = (record: RecordState) => { record.revision++; for (const listener of record.listeners) listener(); };
async function load(record: RecordState) {
  if (record.loaded) return;
  if (!record.loading) record.loading = (async () => {
    try {
      const stored = await AsyncStorage.getItem(record.key);
      if (stored) {
        const value = JSON.parse(stored);
        if (typeof value.mediaId !== "string" || !value.mediaId || typeof value.idempotencyKey !== "string" || !value.idempotencyKey) throw new Error("Invalid image intent");
        record.attempt = { mediaId: value.mediaId, idempotencyKey: value.idempotencyKey };
      }
      record.loaded = true;
      record.error = undefined;
    } catch {
      record.error = "图片发送记录读取失败，请重试。";
      throw new Error(record.error);
    } finally { record.loading = undefined; notify(record); }
  })();
  await record.loading;
}

/** Keep an uncertain image send separate from the editable text draft. */
export function useImageMessageIntent(conversationId: string) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const record = useMemo(() => {
    const key = `campus.draft.user.${encodeURIComponent(userId ?? "")}.message-image.${conversationId}`;
    let value = records.get(key);
    if (!value) { value = { key, attempt: null, busy: false, loaded: false, revision: 0, listeners: new Set() }; records.set(key, value); }
    return value;
  }, [userId, conversationId]);
  const api = useMemo(() => ({
    subscribe(listener: () => void) { record.listeners.add(listener); return () => { record.listeners.delete(listener); }; },
    snapshot: () => record.revision,
    async run(work: () => Promise<void>) {
      if (!userId || record.busy) return;
      record.busy = true; notify(record);
      try { await load(record); await work(); }
      finally { record.busy = false; notify(record); }
    },
    current: () => record.attempt,
    async save(mediaId: string) {
      if (record.attempt) throw new Error("请先处理上一张图片的发送结果。");
      const attempt = { mediaId, idempotencyKey: `image-${Date.now()}-${Math.random().toString(36).slice(2, 12)}` };
      // Persist before POST; an uncertain ACK can then survive process death.
      await AsyncStorage.setItem(record.key, JSON.stringify(attempt));
      record.attempt = attempt; notify(record);
      return attempt;
    },
    async clear(idempotencyKey: string) {
      if (record.attempt?.idempotencyKey !== idempotencyKey) return;
      await AsyncStorage.removeItem(record.key);
      record.attempt = null; notify(record);
    },
  }), [record, userId]);
  useSyncExternalStore(api.subscribe, api.snapshot, api.snapshot);
  useEffect(() => { if (userId) void load(record).catch(() => undefined); }, [record, userId]);
  return { ...api, attempt: record.attempt, busy: record.busy, ready: record.loaded, error: record.error };
}
