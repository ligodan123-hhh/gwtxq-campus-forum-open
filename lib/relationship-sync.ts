export type RelationshipSyncDetail = {
  userId: string;
  following: boolean;
  updatedAt: number;
};

const EVENT_NAME = "gwtxq:relationship-changed";
const STORAGE_KEY = "gwtxq-relationship-sync-v1";

export function publishRelationshipChange(detail: RelationshipSyncDetail) {
  window.dispatchEvent(new CustomEvent<RelationshipSyncDetail>(EVENT_NAME, { detail }));
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(detail));
  } catch {
    // The same-tab custom event still keeps the current UI coherent.
  }
}

export function subscribeRelationshipChange(listener: (detail: RelationshipSyncDetail) => void) {
  const onCustom = (event: Event) => listener((event as CustomEvent<RelationshipSyncDetail>).detail);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      listener(JSON.parse(event.newValue) as RelationshipSyncDetail);
    } catch {
      // Ignore malformed or stale browser storage.
    }
  };
  window.addEventListener(EVENT_NAME, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT_NAME, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}
