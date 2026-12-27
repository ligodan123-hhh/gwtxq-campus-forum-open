import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/auth/auth-context";

type TextAttempt = { body: string; idempotencyKey: string; editVersion: string };
const version = () => `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const messageDraftFormat = "campus.message-draft.v1";
function sendLockStore() {
  let pending = false;
  const listeners = new Set<() => void>();
  return {
    lock: {
      get current() { return pending; },
      set current(value: boolean) {
        if (pending === value) return;
        pending = value;
        for (const listener of listeners) listener();
      },
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => pending,
  };
}
const idleSendStore = sendLockStore();
type DraftRecord = {
  storageKey: string;
  revision: number;
  cleared: boolean;
  loaded: boolean;
  value: string;
  message: boolean;
  editVersion: string;
  attempt: TextAttempt | null;
  sending: ReturnType<typeof sendLockStore>;
  pendingWrite: Promise<void>;
  listeners: Set<(revision: number) => void>;
};
// Re-entering the same composer must share its edit version with an earlier
// send that can still receive an ACK. The account-scoped storage value is the
// durable source for both the text and its uncertain send's idempotency key.
const draftRecords = new Map<string, DraftRecord>();
function draftRecord(storageKey: string, message: boolean) {
  let record = draftRecords.get(storageKey);
  if (!record) {
    record = { storageKey, revision: 0, cleared: false, loaded: false, value: "", message, editVersion: version(), attempt: null, sending: sendLockStore(), pendingWrite: Promise.resolve(), listeners: new Set() };
    draftRecords.set(storageKey, record);
  }
  return record;
}
function decode(stored: string) {
  try {
    const parsed = JSON.parse(stored);
    if (parsed?.format === messageDraftFormat && typeof parsed.text === "string" && typeof parsed.editVersion === "string") {
      const attempt = parsed.attempt;
      return { value: parsed.text, editVersion: parsed.editVersion, attempt: attempt && typeof attempt.body === "string" && typeof attempt.idempotencyKey === "string" && typeof attempt.editVersion === "string" ? attempt as TextAttempt : null };
    }
  } catch { /* Existing drafts are plain text. */ }
  return { value: stored, editVersion: version(), attempt: null };
}
function persist(record: DraftRecord, revision: number, value: string, strict = false) {
  const write = record.pendingWrite.then(async () => {
    if (record.revision !== revision) {
      if (strict) throw new Error("消息草稿已修改，请重新发送。");
      return;
    }
    if (value || record.attempt) {
      const stored = record.message ? JSON.stringify({ format: messageDraftFormat, text: value, editVersion: record.editVersion, attempt: record.attempt }) : value;
      await AsyncStorage.setItem(record.storageKey, stored);
    }
    else await AsyncStorage.removeItem(record.storageKey);
  });
  record.pendingWrite = write.catch(() => undefined);
  return strict ? write : record.pendingWrite;
}

/**
 * Draft persistence.
 *
 * Composing a post or comment is easy to interrupt — a phone call, a tab
 * switch, an accidental back gesture. Drafts are written to AsyncStorage
 * (debounced) so text survives leaving the screen, and cleared explicitly on a
 * successful send.
 */
export function useDraft(key: string, options: { debounceMs?: number; message?: boolean } = {}) {
  const { debounceMs = 400, message = false } = options;
  const { session } = useAuth();
  const userId = session?.user.id;
  const storageKey = userId ? `campus.draft.user.${encodeURIComponent(userId)}.${key}` : null;
  const scope = useMemo(() => ({ storageKey, record: storageKey ? draftRecord(storageKey, message) : null }), [storageKey, message]);
  const currentScope = useRef<typeof scope | null>(scope);
  currentScope.current = scope;
  const [snapshot, setSnapshot] = useState({ scope, value: "", hydrated: false, edited: false, revision: scope.record?.revision ?? 0 });
  const value = snapshot.scope === scope ? snapshot.value : "";
  const hydrated = snapshot.scope === scope && snapshot.hydrated;
  const edited = snapshot.scope === scope && snapshot.edited;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sending = scope.record?.sending ?? idleSendStore;
  const sendPending = useSyncExternalStore(sending.subscribe, sending.getSnapshot, sending.getSnapshot);

  const setValue = useCallback<Dispatch<SetStateAction<string>>>(next => {
    if (currentScope.current !== scope) return;
    const revision = scope.record ? ++scope.record.revision : 0;
    if (scope.record) {
      scope.record.value = typeof next === "function" ? next(scope.record.value) : next;
      scope.record.editVersion = version();
      scope.record.loaded = true;
      scope.record.cleared = false;
      if (!scope.record.sending.lock.current) scope.record.attempt = null;
    }
    setSnapshot(previous => ({
      scope,
      value: scope.record ? scope.record.value : typeof next === "function" ? next(previous.scope === scope ? previous.value : "") : next,
      hydrated: previous.scope === scope && previous.hydrated,
      edited: true,
      revision,
    }));
  }, [scope]);

  useEffect(() => {
    const record = scope.record;
    if (!record) return;
    const acknowledge = (revision: number) => {
      if (currentScope.current !== scope) return;
      if (timer.current) clearTimeout(timer.current);
      setSnapshot(previous => ({ scope, value: "", hydrated: previous.scope === scope && previous.hydrated, edited: true, revision }));
    };
    record.listeners.add(acknowledge);
    return () => { record.listeners.delete(acknowledge); };
  }, [scope]);

  useEffect(() => {
    let cancelled = false;
    currentScope.current = scope;
    const readRevision = scope.record?.revision;
    (async () => {
      let stored = "";
      try {
        stored = storageKey ? (await AsyncStorage.getItem(storageKey)) ?? "" : "";
        if (scope.record && !scope.record.loaded && scope.record.revision === readRevision) {
          const decoded = scope.record.message ? decode(stored) : { value: stored, editVersion: scope.record.editVersion, attempt: null };
          scope.record.value = decoded.value;
          scope.record.editVersion = decoded.editVersion;
          scope.record.attempt = decoded.attempt;
          scope.record.loaded = true;
        }
      } catch {
        // A missing draft is not an error worth surfacing.
      } finally {
        if (!cancelled && currentScope.current === scope) {
          setSnapshot(previous => ({
            scope,
            value: previous.scope === scope && previous.edited ? previous.value : scope.record?.cleared ? "" : scope.record?.loaded ? scope.record.value : "",
            hydrated: true,
            edited: previous.scope === scope && previous.edited,
            revision: previous.scope === scope && previous.edited ? previous.revision : scope.record?.revision ?? 0,
          }));
        }
      }
    })();
    return () => {
      cancelled = true;
      if (currentScope.current === scope) currentScope.current = null;
    };
  }, [scope, storageKey]);

  // Persist user edits only. A failed initial read must not turn the empty
  // display fallback into a deletion of a recoverable stored draft.
  useEffect(() => {
    if (!scope.record || !hydrated || !edited) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void persist(scope.record!, snapshot.revision, value);
    }, debounceMs);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [scope, value, hydrated, edited, snapshot.revision, debounceMs]);

  const clear = useCallback(() => {
    if (currentScope.current !== scope) return;
    if (timer.current) clearTimeout(timer.current);
    setValue("");
    if (scope.record) {
      scope.record.cleared = true;
      scope.record.attempt = null;
      void persist(scope.record, scope.record.revision, "");
    }
  }, [scope, setValue]);

  // Return an ACK bound to this exact saved version, independent of the screen
  // lifetime. A newer edit, even back to the same text, retires that ACK.
  const flush = useCallback(async (messageBody?: string) => {
    const record = scope.record;
    if (currentScope.current !== scope || !record) return Object.assign(async () => {}, { idempotencyKey: undefined as string | undefined });
    if (timer.current) clearTimeout(timer.current);
    const revision = snapshot.scope === scope ? snapshot.revision : record.revision;
    if (messageBody !== undefined) {
      if (!record.message) throw new Error("当前草稿不支持消息发送。");
      if (record.attempt?.body !== messageBody || record.attempt.editVersion !== record.editVersion) {
        record.attempt = { body: messageBody, editVersion: record.editVersion, idempotencyKey: `app-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` };
      }
    }
    const attempt = messageBody !== undefined ? record.attempt : null;
    // A message must not leave the device before its retry key is durable.
    await persist(record, revision, value, messageBody !== undefined);
    return Object.assign(async () => {
      if (attempt && record.attempt?.idempotencyKey === attempt.idempotencyKey) record.attempt = null;
      if (record.revision === revision) {
        const acknowledgedRevision = ++record.revision;
        record.cleared = true;
        record.value = "";
        for (const listener of record.listeners) listener(acknowledgedRevision);
      }
      await persist(record, record.revision, record.value);
    }, { idempotencyKey: attempt?.idempotencyKey });
  }, [scope, snapshot.scope, snapshot.revision, value]);

  return [value, setValue, clear, flush, sending.lock, sendPending] as const;
}
