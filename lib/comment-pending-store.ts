"use client";

// One unresolved comment per account/post. IndexedDB readwrite transactions
// serialize reservation across tabs, and store a selected File across reloads.
const DATABASE = "gwtxq-comment-submissions-v1";
const STORE = "pending";

export type PendingCommentInput = {
  accountId: string;
  postId: string;
  requestId: string;
  body: string;
  replyToCommentId: string | null;
  file: File | null;
};
export type PendingComment = PendingCommentInput & { mediaId: string | null };

const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validate(input: PendingCommentInput): void {
  if (!input.accountId || !input.postId || !requestIdPattern.test(input.requestId) ||
      typeof input.body !== "string" || input.body.length > 2000 ||
      (input.replyToCommentId !== null && typeof input.replyToCommentId !== "string") ||
      (input.file !== null && !(input.file instanceof File))) {
    throw new Error("评论待确认记录无效。");
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(request.error ?? new Error("无法打开评论恢复存储。"));
    request.onblocked = () => reject(new Error("评论恢复存储被其他页面占用，请关闭后重试。"));
  });
}

function key(accountId: string, postId: string): [string, string] {
  if (!accountId || !postId) throw new Error("无法确认评论所属账号或帖子。");
  return [accountId, postId];
}

export async function withLock<T>(accountId: string, postId: string, action: () => Promise<T>): Promise<T> {
  const scope = key(accountId, postId);
  if (typeof navigator === "undefined" || !navigator.locks) {
    throw new Error("当前浏览器无法安全协调评论发送，请更新浏览器后重试。");
  }
  return navigator.locks.request(`gwtxq-comment:${JSON.stringify(scope)}`, { mode: "exclusive", ifAvailable: true }, async lock => {
    if (!lock) throw new Error("另一页面正在处理这条评论，请稍后重试。");
    return action();
  });
}

function validStored(value: unknown, accountId: string, postId: string): PendingComment {
  if (!value || typeof value !== "object") throw new Error("评论待确认记录无法读取。");
  const item = value as PendingComment;
  validate(item);
  if (item.accountId !== accountId || item.postId !== postId ||
      (item.mediaId !== null && (typeof item.mediaId !== "string" || !item.mediaId))) {
    throw new Error("评论待确认记录无法读取。");
  }
  return item;
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore, finish: (value: T) => void, abort: (cause: unknown) => void) => void): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      let result: T;
      let failure: unknown;
      const tx = database.transaction(STORE, mode);
      const abort = (cause: unknown) => { failure = cause; tx.abort(); };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error("评论恢复存储操作失败。"));
      tx.onerror = () => { /* onabort supplies the failure after rollback. */ };
      try { action(tx.objectStore(STORE), value => { result = value; }, abort); }
      catch (cause) { abort(cause); }
    });
  } finally { database.close(); }
}

export async function read(accountId: string, postId: string): Promise<PendingComment | null> {
  const id = key(accountId, postId);
  return transaction("readonly", (store, finish, abort) => {
    const request = store.get(id);
    request.onsuccess = () => {
      try { finish(request.result === undefined ? null : validStored(request.result, accountId, postId)); }
      catch (cause) { abort(cause); }
    };
  });
}

export async function reserve(input: PendingCommentInput): Promise<{ created: boolean; intent: PendingComment }> {
  validate(input);
  const id = key(input.accountId, input.postId);
  return transaction("readwrite", (store, finish, abort) => {
    const request = store.get(id);
    request.onsuccess = () => {
      try {
        if (request.result !== undefined) {
          finish({ created: false, intent: validStored(request.result, input.accountId, input.postId) });
          return;
        }
        const intent: PendingComment = { ...input, mediaId: null };
        store.add(intent, id);
        finish({ created: true, intent });
      } catch (cause) { abort(cause); }
    };
  });
}

export async function saveUploaded(accountId: string, postId: string, requestId: string, mediaId: string): Promise<string | null> {
  if (!mediaId) throw new Error("评论图片标识无效。");
  const id = key(accountId, postId);
  return transaction("readwrite", (store, finish, abort) => {
    const request = store.get(id);
    request.onsuccess = () => {
      try {
        if (request.result === undefined) { finish(null); return; }
        const current = validStored(request.result, accountId, postId);
        if (current.requestId !== requestId) { finish(null); return; }
        if (current.mediaId) { finish(current.mediaId); return; }
        // Once uploaded, the stable media ID is sufficient for exact replay.
        store.put({ ...current, file: null, mediaId }, id);
        finish(mediaId);
      } catch (cause) { abort(cause); }
    };
  });
}

export async function acknowledge(accountId: string, postId: string, requestId: string): Promise<boolean> {
  const id = key(accountId, postId);
  return transaction("readwrite", (store, finish, abort) => {
    const request = store.get(id);
    request.onsuccess = () => {
      try {
        if (request.result === undefined) { finish(false); return; }
        const current = validStored(request.result, accountId, postId);
        if (current.requestId !== requestId) { finish(false); return; }
        store.delete(id);
        finish(true);
      } catch (cause) { abort(cause); }
    };
  });
}
