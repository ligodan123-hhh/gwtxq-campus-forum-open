import { useNavigation, type NavigationContainerRef } from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/auth/auth-context";
import type { RootStackParamList } from "@/navigation/types";
import { openResolvedTarget } from "@/lib/navigation";
import { addJpushNotificationOpenListener } from "@/lib/jpush.native";
import { notificationPreferencesKey, useNotificationPreferences } from "@/hooks/notification-preferences";
import { useMarkNotificationsRead } from "@/hooks/queries";
import {
  configureNotificationHandler,
  parsePushRoute,
  registerForPushNotificationsAsync,
  setForegroundNotificationPreferences,
} from "@/lib/push";

type Nav = NavigationContainerRef<RootStackParamList>;

/**
 * Bridges expo-notifications into the authenticated app.
 *
 * Rendered once alongside the root navigator. It:
 *  - installs the foreground notification handler on mount;
 *  - once a session exists, requests permission and uploads the Expo Push token
 *    after the backend acknowledges registration;
 *  - handles cold and running notification taps after auth and navigation
 *    are ready, and prevents duplicate or cross-session navigation.
 */
export function PushBridge() {
  const { session } = useAuth();
  const userId = session?.user.id ?? "";
  const queryClient = useQueryClient();
  const preferences = useNotificationPreferences(userId);
  const markRead = useMarkNotificationsRead();
  const navigation = useNavigation<Nav>();
  const navRef = useRef(navigation);
  navRef.current = navigation;
  const userRef = useRef(session?.user.id);
  userRef.current = session?.user.id;
  const handledRef = useRef(new Set<string>());

  // Install the foreground handler exactly once.
  useEffect(() => {
    configureNotificationHandler();
  }, []);

  useEffect(() => {
    setForegroundNotificationPreferences(userId && preferences.data?.pushAvailable ? preferences.data.preferences : null, userId);
    return () => setForegroundNotificationPreferences(null);
  }, [userId, preferences.data]);

  useEffect(() => () => {
    if (userId) queryClient.removeQueries({ queryKey: notificationPreferencesKey(userId), exact: true });
  }, [userId, queryClient]);

  // Register the token as soon as we know who the user is.
  useEffect(() => {
    if (!session || !preferences.data?.pushAvailable || !preferences.data.preferences.enabled) return;
    void registerForPushNotificationsAsync();
  }, [session?.user.id, preferences.data?.pushAvailable, preferences.data?.preferences.enabled]);

  // A native cold-start response can precede the JS listener and auth probe.
  useEffect(() => {
    let disposed = false;
    let pending: Notifications.NotificationResponse | null = null;
    let pendingJpush: { key: string; route: ReturnType<typeof parsePushRoute>; notificationId: string | null } | null = null;
    const userId = session?.user.id;
    const clearResponse = () => { void Notifications.clearLastNotificationResponseAsync().catch(() => undefined); };
    const openRoute = (route: ReturnType<typeof parsePushRoute>, notificationId?: string | null) => {
      if (route.name === "Messages") navRef.current.navigate("Tabs", { screen: "Messages", params: route.params ?? {} } as never);
      else openResolvedTarget(navRef.current, route);
      // 推送直达即视为已读（抖音式），并刷新未读摘要。
      if (notificationId) {
        markRead.mutate({ id: notificationId }, {
          onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: ["unread"] });
            void queryClient.invalidateQueries({ queryKey: ["notifications"] });
          },
        });
      }
    };
    const remember = (key: string) => {
      handledRef.current.add(key);
      if (handledRef.current.size > 50) handledRef.current.delete(handledRef.current.values().next().value!);
    };
    const keyOf = (response: Notifications.NotificationResponse) => `${response.notification.request.identifier}:${response.actionIdentifier}`;
    const flush = () => {
      if (disposed || !userId || userRef.current !== userId || !navRef.current.isReady()) return;
      if (pending) {
        const response = pending;
        pending = null;
        const key = keyOf(response);
        if (handledRef.current.has(key)) return;
        remember(key);
        const data = response.notification.request.content.data as Record<string, unknown>;
        if (data?.recipientId !== userId) { clearResponse(); return; }
        openRoute(parsePushRoute(data), typeof data?.notificationId === "string" ? data.notificationId : null);
        clearResponse();
      }
      if (pendingJpush) {
        const next = pendingJpush;
        pendingJpush = null;
        if (handledRef.current.has(next.key)) return;
        remember(next.key);
        openRoute(next.route, next.notificationId);
      }
    };
    const enqueue = (response: Notifications.NotificationResponse | null) => {
      if (disposed || !response || handledRef.current.has(keyOf(response))) return;
      if (!userId || userRef.current !== userId) { clearResponse(); return; }
      pending = response;
      flush();
    };
    const removeJpush = addJpushNotificationOpenListener((event) => {
      if (disposed || !userId || event.extras?.recipientId !== userId) return;
      const route = parsePushRoute(event.extras);
      const key = `jpush:${event.messageID ?? JSON.stringify(event.extras ?? {})}:opened`;
      if (handledRef.current.has(key)) return;
      pendingJpush = {
        key,
        route,
        notificationId: typeof event.extras?.notificationId === "string" ? event.extras.notificationId : null,
      };
      flush();
    });
    const sub = Notifications.addNotificationResponseReceivedListener(enqueue);
    const removeReady = navigation.addListener("ready", flush);
    const removeState = navigation.addListener("state", flush);
    void Notifications.getLastNotificationResponseAsync().then(enqueue).catch(() => undefined);
    return () => {
      disposed = true;
      if (pending && userRef.current !== userId) {
        handledRef.current.add(keyOf(pending));
        clearResponse();
      }
      pending = null;
      pendingJpush = null;
      sub.remove();
      removeJpush();
      removeReady();
      removeState();
    };
  }, [session?.user.id, navigation]);

  return null;
}
