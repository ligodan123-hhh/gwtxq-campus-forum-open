import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notificationPreferencesApi } from "@/api/notification-preferences";
import type { NotificationPreferences, NotificationPreferencesResponse } from "../../../lib/notification-preferences";

export const notificationPreferencesKey = (userId: string) => ["notification-preferences", userId] as const;
export function notificationPreferenceAccessDenied(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  return status === 401 || status === 403;
}

export function useNotificationPreferences(userId: string) {
  const client = useQueryClient();
  const queryKey = notificationPreferencesKey(userId);
  return useQuery<NotificationPreferencesResponse | null>({
    queryKey, enabled: Boolean(userId), retry: false, staleTime: 30_000, refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      try { return await notificationPreferencesApi.get(signal); }
      catch (error) {
        // A null cache entry also prevents a late mutation ACK from restoring private data.
        if (notificationPreferenceAccessDenied(error)) client.setQueryData(queryKey, null);
        throw error;
      }
    },
  });
}

export function useUpdateNotificationPreferences(userId: string) {
  const client = useQueryClient();
  const queryKey = notificationPreferencesKey(userId);
  return useMutation({
    mutationFn: (patch: Partial<NotificationPreferences>) => notificationPreferencesApi.update(patch),
    onMutate: async () => { await client.cancelQueries({ queryKey, exact: true }); },
    onSuccess: async ack => {
      await client.cancelQueries({ queryKey, exact: true });
      const state = client.getQueryState(queryKey);
      if (state && state.data !== null) client.setQueryData(queryKey, ack);
    },
    onError: async error => {
      if (notificationPreferenceAccessDenied(error)) {
        await client.cancelQueries({ queryKey, exact: true });
        client.setQueryData(queryKey, null);
      }
    },
  });
}
