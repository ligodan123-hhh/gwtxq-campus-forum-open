export const NOTIFICATION_DND_RANGES = ["22:00 - 08:00", "23:00 - 07:00", "00:00 - 07:00"] as const;
export type NotificationPreferences = {
  enabled: boolean;
  comments: boolean;
  likes: boolean;
  messages: boolean;
  follows: boolean;
  announcements: boolean;
  activity: boolean;
  dnd: boolean;
  dndRange: (typeof NOTIFICATION_DND_RANGES)[number];
};
export type NotificationPreferencesResponse = { preferences: NotificationPreferences; pushAvailable: boolean };
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  enabled: false, comments: true, likes: true, messages: true, follows: true,
  announcements: true, activity: false, dnd: false, dndRange: "23:00 - 07:00",
};
export const NOTIFICATION_PREFERENCE_PREFIX = "__gwtxq_notification_v1_";
export function isReservedNotificationPreferenceKey(key: string): boolean {
  return key === "notificationPreferences" || key.startsWith(NOTIFICATION_PREFERENCE_PREFIX);
}

export function readNotificationPreferences(privacy: Record<string, unknown> | null | undefined): NotificationPreferences {
  const namespace = privacy?.notificationPreferences;
  const stored = namespace && typeof namespace === "object" && !Array.isArray(namespace) ? namespace as Record<string, unknown> : {};
  const result = { ...DEFAULT_NOTIFICATION_PREFERENCES };
  for (const key of Object.keys(result) as Array<keyof NotificationPreferences>) {
    if (key === "dndRange") {
      if (NOTIFICATION_DND_RANGES.includes(stored[key] as NotificationPreferences["dndRange"])) result.dndRange = stored[key] as NotificationPreferences["dndRange"];
    } else {
      const flat = privacy?.[NOTIFICATION_PREFERENCE_PREFIX + key];
      if (typeof flat === "boolean") result[key] = flat;
      else if (stored[key] === "true" || stored[key] === "false") result[key] = stored[key] === "true";
    }
  }
  const flag22 = privacy?.[NOTIFICATION_PREFERENCE_PREFIX + "dnd22to08"];
  const flag00 = privacy?.[NOTIFICATION_PREFERENCE_PREFIX + "dnd00to07"];
  if (typeof flag22 === "boolean" || typeof flag00 === "boolean") {
    result.dndRange = flag22 === true && flag00 !== true ? "22:00 - 08:00"
      : flag00 === true && flag22 !== true ? "00:00 - 07:00" : "23:00 - 07:00";
  }
  return result;
}

/** Boolean storage is accepted by the previous release's generic privacy API after rollback. */
export function notificationPreferenceMap(patch: Partial<NotificationPreferences>): Record<string, boolean> {
  const stored: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === "dndRange") {
      stored[NOTIFICATION_PREFERENCE_PREFIX + "dnd22to08"] = value === "22:00 - 08:00";
      stored[NOTIFICATION_PREFERENCE_PREFIX + "dnd00to07"] = value === "00:00 - 07:00";
    } else if (typeof value === "boolean") stored[NOTIFICATION_PREFERENCE_PREFIX + key] = value;
  }
  return stored;
}

const shanghaiClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const quietRanges: Record<NotificationPreferences["dndRange"], readonly [number, number]> = {
  "22:00 - 08:00": [22 * 60, 8 * 60], "23:00 - 07:00": [23 * 60, 7 * 60], "00:00 - 07:00": [0, 7 * 60],
};
const categoryPreference: Record<string, keyof Omit<NotificationPreferences, "dndRange">> = {
  like: "likes", likes: "likes", comment: "comments", comments: "comments", "comment-reply": "comments", reply: "comments", replies: "comments",
  dm: "messages", message: "messages", mention: "messages", mentions: "messages", follow: "follows", follows: "follows",
  announcement: "announcements", announcements: "announcements", system: "announcements", activity: "activity", recommendation: "activity",
};

/** Applies to remote delivery on the server and presentation in the foreground. */
export function isRemotePushAllowed(preferences: NotificationPreferences, category?: string, now = new Date()): boolean {
  if (!preferences.enabled) return false;
  const field = category ? categoryPreference[category] : undefined;
  if (field && !preferences[field]) return false;
  if (!preferences.dnd) return true;
  const parts = shanghaiClock.formatToParts(now);
  const minutes = Number(parts.find(part => part.type === "hour")?.value) * 60 + Number(parts.find(part => part.type === "minute")?.value);
  const [start, end] = quietRanges[preferences.dndRange];
  return !(start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end);
}

export function confirmNotificationPreferencesResponse(value: unknown): NotificationPreferencesResponse {
  const response = value as NotificationPreferencesResponse | null;
  const preferences = response?.preferences;
  if (!preferences || typeof response.pushAvailable !== "boolean" ||
      Object.keys(DEFAULT_NOTIFICATION_PREFERENCES).some(key => key === "dndRange"
        ? !NOTIFICATION_DND_RANGES.includes(preferences.dndRange)
        : typeof preferences[key as Exclude<keyof NotificationPreferences, "dndRange">] !== "boolean")) {
    throw new Error("服务端未确认通知设置，请重试。");
  }
  return { preferences: { ...preferences }, pushAvailable: response.pushAvailable };
}
