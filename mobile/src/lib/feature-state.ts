import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * W3-B local state for feature-circle workflows that have no backend field yet.
 *
 * The Staging API models feature posts as ordinary typed posts; the errand
 * acceptance flow, lost-and-found resolution and skill booking are information
 * matching only (no payment / order / escrow), so their lifecycle lives on the
 * device keyed by postId. Keeping it in one module means the list and detail
 * screens read the same source and can hydrate synchronously from an in-memory
 * cache after the first load.
 */

const KEYS = {
  errand: "campus:w3b:errand-status:v1",
  lost: "campus:w3b:lost-status:v1",
  booking: "campus:w3b:skill-booking:v1",
} as const;

export type ErrandStatus = "claimed" | "done";
export type LostStatus = "found" | "claimed";
export type BookingStatus = "pending" | "confirmed" | "done";

type Store = Record<string, string>;

const cache: Record<keyof typeof KEYS, Store> = {
  errand: {},
  lost: {},
  booking: {},
};
let hydrated: Record<keyof typeof KEYS, boolean> = { errand: false, lost: false, booking: false };

async function loadBucket(bucket: keyof typeof KEYS): Promise<Store> {
  if (hydrated[bucket]) return cache[bucket];
  try {
    const raw = await AsyncStorage.getItem(KEYS[bucket]);
    cache[bucket] = raw ? (JSON.parse(raw) as Store) : {};
  } catch {
    cache[bucket] = {};
  }
  hydrated[bucket] = true;
  return cache[bucket];
}

async function saveBucket(bucket: keyof typeof KEYS, value: Store): Promise<void> {
  cache[bucket] = value;
  try {
    await AsyncStorage.setItem(KEYS[bucket], JSON.stringify(value));
  } catch {
    // Best-effort local state; a failed write just means the next cold start
    // loses the lifecycle transition. Never crash the UI over it.
  }
}

/* ------------------------------------------------------------ errand --- */

export async function getErrandStatus(postId: string): Promise<ErrandStatus | null> {
  const bucket = await loadBucket("errand");
  return (bucket[postId] as ErrandStatus | undefined) ?? null;
}

export async function setErrandStatus(postId: string, status: ErrandStatus): Promise<void> {
  const bucket = await loadBucket("errand");
  bucket[postId] = status;
  await saveBucket("errand", bucket);
}

/** Synchronous read for list rendering (after first hydration; falls back to null). */
export function peekErrandStatus(postId: string): ErrandStatus | null {
  return (cache.errand[postId] as ErrandStatus | undefined) ?? null;
}

/* --------------------------------------------------------------- lost --- */

export async function getLostStatus(postId: string): Promise<LostStatus | null> {
  const bucket = await loadBucket("lost");
  return (bucket[postId] as LostStatus | undefined) ?? null;
}

export async function setLostStatus(postId: string, status: LostStatus): Promise<void> {
  const bucket = await loadBucket("lost");
  bucket[postId] = status;
  await saveBucket("lost", bucket);
}

export function peekLostStatus(postId: string): LostStatus | null {
  return (cache.lost[postId] as LostStatus | undefined) ?? null;
}

/* ------------------------------------------------------------ booking --- */

export async function getBookingStatus(postId: string): Promise<BookingStatus | null> {
  const bucket = await loadBucket("booking");
  return (bucket[postId] as BookingStatus | undefined) ?? null;
}

export async function setBookingStatus(postId: string, status: BookingStatus): Promise<void> {
  const bucket = await loadBucket("booking");
  bucket[postId] = status;
  await saveBucket("booking", bucket);
}

export function peekBookingStatus(postId: string): BookingStatus | null {
  return (cache.booking[postId] as BookingStatus | undefined) ?? null;
}
