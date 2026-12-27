import { api } from "./client";
import { confirmNotificationPreferencesResponse, type NotificationPreferences } from "../../../lib/notification-preferences";

const path = "/api/me/notification-preferences";
export const notificationPreferencesApi = {
  get: async (signal?: AbortSignal) => confirmNotificationPreferencesResponse(await api.get(path, { signal })),
  update: async (patch: Partial<NotificationPreferences>) => confirmNotificationPreferencesResponse(await api.patch(path, patch)),
};
