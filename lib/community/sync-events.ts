export type CommunitySyncEvent =
  | { type: "content.changed"; contentId?: string }
  | { type: "unread.changed" }
  | { type: "reports.changed" }
  | { type: "preferences.changed" };

const channelName = "gdufs-community-sync-v1";
const sourceId =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;

type CommunitySyncEnvelope = {
  sourceId: string;
  event: CommunitySyncEvent;
};

export function broadcastCommunitySync(event: CommunitySyncEvent) {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
  const channel = new BroadcastChannel(channelName);
  channel.postMessage({ sourceId, event } satisfies CommunitySyncEnvelope);
  channel.close();
}

export function subscribeCommunitySync(
  listener: (event: CommunitySyncEvent) => void,
) {
  if (typeof window === "undefined" || !("BroadcastChannel" in window))
    return () => undefined;
  const channel = new BroadcastChannel(channelName);
  channel.onmessage = (message: MessageEvent<CommunitySyncEnvelope>) => {
    if (!message.data || message.data.sourceId === sourceId) return;
    listener(message.data.event);
  };
  return () => channel.close();
}
