import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const TOKEN_KEY = "campus.mobile.session";
const LOGOUT_INTENT_KEY = "campus.mobile.logout-pending";
type LogoutIntent = "pending" | "confirmed" | `pending-proof:${string}`;
let logoutIntent: LogoutIntent | null = null;

/**
 * Bearer-token persistence.
 *
 * SecureStore is backed by the iOS Keychain and Android Keystore, so the token
 * is never written to plain app storage. On web (dev-only target) SecureStore is
 * unavailable, so we fall back to localStorage which is acceptable there.
 */

const memoryFallback: { value: string | null } = { value: null };

async function webGet() {
  if (typeof localStorage === "undefined") return memoryFallback.value;
  return localStorage.getItem(TOKEN_KEY);
}

export async function readToken(): Promise<string | null> {
  try {
    if (Platform.OS === "web") return await webGet();
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return memoryFallback.value;
  }
}

export async function writeToken(token: string): Promise<void> {
  // Keep the issued bearer in memory so it can be revoked if persistence fails.
  memoryFallback.value = token;
  if (Platform.OS === "web") {
    if (typeof localStorage === "undefined") throw new Error("会话存储不可用。");
    localStorage.setItem(TOKEN_KEY, token);
    if (localStorage.getItem(TOKEN_KEY) !== token) throw new Error("会话保存未确认。");
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  if (await SecureStore.getItemAsync(TOKEN_KEY) !== token) throw new Error("会话保存未确认。");
}

/** Check the current bearer survived storage without replacing the in-memory copy. */
export async function hasPersistedSessionToken(): Promise<boolean> {
  if (!cachedToken) return false;
  try {
    const stored = Platform.OS === "web" ? await webGet() : await SecureStore.getItemAsync(TOKEN_KEY);
    return stored === cachedToken;
  } catch { return false; }
}

export async function clearToken(): Promise<void> {
  memoryFallback.value = null;
  try {
    if (Platform.OS === "web") {
      if (typeof localStorage !== "undefined") localStorage.removeItem(TOKEN_KEY);
      return;
    }
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // Nothing more we can do; memory is already cleared.
  }
}

/**
 * In-memory mirror so the API client can attach the Authorization header
 * synchronously without awaiting storage on every request.
 */
let cachedToken: string | null = null;

export function getCachedToken() {
  return cachedToken;
}

export async function primeTokenCache() {
  cachedToken = await readToken();
  return cachedToken;
}

/** Fail closed when restoring: an unreadable token is not proof of absence. */
export async function primeTokenCacheStrict() {
  cachedToken = Platform.OS === "web" ? await webGet() : await SecureStore.getItemAsync(TOKEN_KEY);
  return cachedToken;
}

/** Only a non-secret marker is stored outside SecureStore. */
export function requestLogoutIntent() { logoutIntent = "pending"; }

export async function readLogoutIntent(): Promise<LogoutIntent | null> {
  if (logoutIntent) return logoutIntent;
  const value = await AsyncStorage.getItem(LOGOUT_INTENT_KEY);
  if (value === "confirmed") return (logoutIntent = value);
  if (value?.startsWith("pending-proof:") && value.length > "pending-proof:".length) return (logoutIntent = value as LogoutIntent);
  if (value !== null) return (logoutIntent = "pending");
  return null;
}

export async function persistLogoutIntent(intent: LogoutIntent) {
  await AsyncStorage.setItem(LOGOUT_INTENT_KEY, intent);
  if (await AsyncStorage.getItem(LOGOUT_INTENT_KEY) !== intent) throw new Error("退出状态保存未确认。");
  logoutIntent = intent;
}

export async function clearLogoutIntent() {
  await AsyncStorage.removeItem(LOGOUT_INTENT_KEY);
  logoutIntent = null;
}

/** Do not retire the intent until persistent token deletion is confirmed. */
export async function clearSessionTokenVerified() {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(TOKEN_KEY);
      if (localStorage.getItem(TOKEN_KEY) !== null) throw new Error("会话清理未确认。");
    }
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    if (await SecureStore.getItemAsync(TOKEN_KEY) !== null) throw new Error("会话清理未确认。");
  }
  memoryFallback.value = null;
  cachedToken = null;
}

export async function setSessionToken(token: string | null) {
  cachedToken = token;
  if (token) await writeToken(token);
  else await clearToken();
}
