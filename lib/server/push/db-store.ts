import { and, eq, gt, sql } from "drizzle-orm";
import { Expo } from "expo-server-sdk";

import { getDatabase } from "@/lib/server/db/client";
import { conversationMembers, pushTokens, sessions, userPreferences } from "@/lib/server/db/schema";
import { readNotificationPreferences } from "@/lib/notification-preferences";

import type { PushTokenStore } from "./sender";
import { isJpushRegistrationId } from "./jpush";

/**
 * Drizzle-backed push token store. Resolved lazily by `sender.ts` on the first
 * real send in the Next.js runtime — never imported by the unit tests.
 *
 * A mobile token is live only while its server-bound session is live.
 * Legacy labels, expired and revoked sessions are suppressed until re-registration.
 */
export const databasePushTokenStore: PushTokenStore = {
  async getNotificationPreferencesForUser(userId) {
    const [row] = await getDatabase().select({ privacy: userPreferences.privacy }).from(userPreferences).where(eq(userPreferences.userId, userId)).limit(1);
    return readNotificationPreferences(row?.privacy);
  },
  async canReceiveConversationPush(userId, conversationId) {
    const [member] = await getDatabase().select({ muted: conversationMembers.muted, archivedAt: conversationMembers.archivedAt }).from(conversationMembers)
      .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId))).limit(1);
    return Boolean(member && !member.muted && !member.archivedAt);
  },
  async getTokensForUser(userId) {
    const db = getDatabase();
    // Expo/FCM tokens are device-bound: they only count while the owning mobile
    // session is alive. Domestic (JPush) registration ids are bound to the app
    // install instead, so they are kept even though their `deviceId` is a
    // synthetic label rather than a session id.
    const [sessionBound, allRows] = await Promise.all([
      db
        .select({ token: pushTokens.token })
        .from(pushTokens)
        .innerJoin(sessions, and(sql`${sessions.id}::text = ${pushTokens.deviceId}`,
          eq(sessions.userId, pushTokens.userId), eq(sessions.audience, "mobile"), gt(sessions.expiresAt, new Date())))
        .where(eq(pushTokens.userId, userId)),
      db.select({ token: pushTokens.token }).from(pushTokens).where(eq(pushTokens.userId, userId)),
    ]);
    const liveExpoTokens = new Set(sessionBound.map((row) => row.token));
    // The unique token index already guarantees one row per token; anything that
    // is neither a live Expo token nor a well-formed JPush id is dropped.
    return allRows
      .map((row) => row.token)
      .filter((token) => liveExpoTokens.has(token) || isJpushRegistrationId(token))
      .filter((token) => Expo.isExpoPushToken(token) || isJpushRegistrationId(token));
  },
  async removeToken(token) {
    const db = getDatabase();
    await db.delete(pushTokens).where(eq(pushTokens.token, token));
  },
};
