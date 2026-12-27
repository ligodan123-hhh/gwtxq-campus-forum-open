import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { sessionApi } from "@/api/endpoints";
import { setApiUnauthorizedHandler } from "@/api/client";
import type { SessionViewModel } from "@/api/types";
import { ApiError } from "@/api/envelope";
import { clearRevokedPushProof, retryPendingPushRevocationAsync, unregisterPushNotificationsAsync } from "@/lib/push";
import { clearLogoutIntent, clearSessionTokenVerified, getCachedToken, hasPersistedSessionToken, persistLogoutIntent, primeTokenCacheStrict, readLogoutIntent, requestLogoutIntent, setSessionToken } from "./token-store";

type AuthenticatedSession = Extract<SessionViewModel, { authenticated: true }>;
type Recovery = "revocation" | "session" | "logout" | "logout-volatile" | "logout-storage" | "logout-missing" | null;

type AuthState = {
  /** True until the persisted token has been checked against the server. */
  loading: boolean;
  session: AuthenticatedSession | null;
  /** A boot or account transition could not be safely confirmed. */
  recovery: Recovery;
  retryRecovery: () => Promise<void>;
  /** Changes whenever the authenticated cache and screen state must be reset. */
  sessionEpoch: number;
  signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Re-read the session from the server (e.g. after a profile edit). */
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [recovery, setRecovery] = useState<Recovery>(null);
  const [{ session, sessionEpoch }, setIdentity] = useState<{
    session: AuthenticatedSession | null;
    sessionEpoch: number;
  }>({ session: null, sessionEpoch: 0 });
  const mounted = useRef(false);
  const generation = useRef(0);
  const refreshGeneration = useRef(0);
  const transitioning = useRef(false);
  const transition = useRef(Promise.resolve());
  const recoveryRef = useRef<Recovery>(null);
  const recoveryAttempt = useRef<Promise<void> | null>(null);
  const primed = useRef(false);
  const sessionRef = useRef<AuthenticatedSession | null>(null);

  const updateRecovery = useCallback((next: Recovery) => {
    recoveryRef.current = next;
    setRecovery(next);
  }, []);

  const setSession = useCallback((next: AuthenticatedSession | null, reset = false) => {
    sessionRef.current = next;
    setIdentity(previous => ({
      session: next,
      sessionEpoch: previous.sessionEpoch +
        (reset || previous.session?.user.id !== next?.user.id ? 1 : 0),
    }));
  }, []);

  // Token persistence and push revocation must finish before another identity
  // starts using them. A newer intent immediately invalidates older responses.
  const runTransition = useCallback((work: (isCurrent: () => boolean) => Promise<void>) => {
    const version = ++generation.current;
    transitioning.current = true;
    const isCurrent = () => mounted.current && generation.current === version;
    const pending = transition.current.then(async () => {
      if (!isCurrent()) return;
      try { await work(isCurrent); }
      finally {
        if (isCurrent()) {
          transitioning.current = false;
          setLoading(false);
        }
      }
    });
    transition.current = pending.catch(() => undefined);
    return pending;
  }, []);

  // Complete this barrier even if a newer identity transition was requested.
  const finishLogout = useCallback(async (): Promise<Recovery> => {
    let intent = await readLogoutIntent();
    if (!intent) return null;
    let durable = true;
    if (intent !== "confirmed") {
      let boundProofId = intent.startsWith("pending-proof:") ? intent.slice("pending-proof:".length) : null;
      try { await persistLogoutIntent(intent); } catch { durable = false; }
      try {
        const retired = await unregisterPushNotificationsAsync(boundProofId, async proofId => {
          await persistLogoutIntent(`pending-proof:${proofId}`);
          durable = true;
          boundProofId = proofId;
        }, async () => {
          await persistLogoutIntent("confirmed");
        });
        if (!retired) return !durable ? "logout-volatile" : !getCachedToken() ? "logout-missing" : "logout";
      } catch {
        // A marker alone cannot recover an issued bearer after process death.
        if (!durable || (getCachedToken() && !await hasPersistedSessionToken() && !boundProofId)) return "logout-volatile";
        return "logout";
      }
      intent = "confirmed";
    }
    try {
      await clearRevokedPushProof();
      await clearSessionTokenVerified();
      await clearLogoutIntent();
    } catch { return "logout"; }
    return null;
  }, []);

  const restoreSession = useCallback(async (isCurrent: () => boolean) => {
    let pending;
    try {
      pending = await readLogoutIntent();
      if (!primed.current) { await primeTokenCacheStrict(); primed.current = true; }
    } catch {
      if (isCurrent()) updateRecovery("logout-storage");
      return;
    }
    if (!isCurrent()) return;
    if (pending) {
      let failed: Recovery;
      try { failed = await finishLogout(); } catch { failed = "logout-storage"; }
      if (isCurrent()) updateRecovery(failed);
      return;
    }
    try { await retryPendingPushRevocationAsync(); }
    catch {
      if (isCurrent()) updateRecovery("revocation");
      return;
    }
    if (!isCurrent()) return;
    if (!getCachedToken()) { updateRecovery(null); return; }
    try {
      const current = await sessionApi.current();
      if (!isCurrent()) return;
      setSession(current.authenticated ? current : null);
      if (!current.authenticated) await setSessionToken(null);
      if (isCurrent()) updateRecovery(null);
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof ApiError && error.isAuthError) {
        await setSessionToken(null);
        if (isCurrent()) { setSession(null); updateRecovery(null); }
      } else {
        updateRecovery("session");
      }
    }
  }, [finishLogout, setSession, updateRecovery]);

  /** Restore only after old-device revocation and a server session check. */
  useEffect(() => {
    mounted.current = true;
    void runTransition(async isCurrent => {
      await restoreSession(isCurrent);
    });
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, [runTransition, restoreSession]);

  const retryRecovery = useCallback(() => {
    if (recoveryAttempt.current) return recoveryAttempt.current;
    if (!recoveryRef.current) return Promise.resolve();
    const attempt = runTransition(restoreSession);
    recoveryAttempt.current = attempt;
    void attempt.then(
      () => { if (recoveryAttempt.current === attempt) recoveryAttempt.current = null; },
      () => { if (recoveryAttempt.current === attempt) recoveryAttempt.current = null; },
    );
    return attempt;
  }, [runTransition, restoreSession]);

  const signIn = useCallback(async (identifier: string, password: string) => {
    setSession(null);
    await runTransition(async isCurrent => {
      try {
        const pending = await readLogoutIntent();
        if (!primed.current) { await primeTokenCacheStrict(); primed.current = true; }
        if (pending) {
          const failed = await finishLogout();
          if (failed) {
            if (isCurrent()) updateRecovery(failed);
            throw new Error("退出尚未完成，请重试。");
          }
        }
      } catch (error) {
        if (isCurrent() && !recoveryRef.current?.startsWith("logout")) updateRecovery("logout-storage");
        throw error;
      }
      if (!isCurrent()) return;
      try {
        if (getCachedToken()) {
          requestLogoutIntent();
          const failed = await finishLogout();
          if (failed) {
            if (isCurrent()) updateRecovery(failed);
            throw new Error("上次会话尚未安全结束，请重试。");
          }
        } else {
          await retryPendingPushRevocationAsync();
        }
      } catch (error) {
        if (isCurrent() && !recoveryRef.current?.startsWith("logout")) updateRecovery("revocation");
        throw error;
      }
      if (!isCurrent()) return;
      updateRecovery(null);
      const result = await sessionApi.login(identifier, password);
      let persistenceFailed = false;
      try { await setSessionToken(result.token); }
      catch { persistenceFailed = true; }
      if (persistenceFailed || !isCurrent()) {
        // An issued bearer must be retired even if a newer transition arrived.
        requestLogoutIntent();
        let failed: Recovery;
        try { failed = await finishLogout(); } catch { failed = "logout-volatile"; }
        if (isCurrent()) updateRecovery(failed);
        if (persistenceFailed) throw new Error("无法安全保存登录状态，请检查设备存储后重试。");
        return;
      }
      let current: SessionViewModel;
      try {
        current = await sessionApi.current();
      } catch (error) {
        if (!isCurrent()) return;
        if (error instanceof ApiError && error.isAuthError) {
          await setSessionToken(null);
          if (isCurrent()) updateRecovery(null);
        } else {
          updateRecovery("session");
        }
        throw error;
      }
      if (!isCurrent()) return;
      if (!current.authenticated) {
        await setSessionToken(null);
        throw new ApiError(401, "session_not_established", "登录未生效，请重试。");
      }
      setSession(current, true);
    });
  }, [finishLogout, runTransition, setSession, updateRecovery]);

  const signOut = useCallback(async () => {
    // Stop exposing private data while the old device/session is being revoked.
    setSession(null);
    requestLogoutIntent();
    await runTransition(async isCurrent => {
      let failed: Recovery;
      try { failed = await finishLogout(); } catch { failed = "logout-storage"; }
      if (isCurrent()) updateRecovery(failed);
    });
  }, [finishLogout, runTransition, setSession, updateRecovery]);

  useEffect(() => setApiUnauthorizedHandler(() => {
    if (!sessionRef.current || transitioning.current) return;
    void signOut();
  }), [signOut]);

  const refreshIdentity = session?.user.id ?? null;
  const refreshVersion = generation.current;
  const refresh = useCallback(async () => {
    if (!refreshIdentity || sessionRef.current?.user.id !== refreshIdentity || generation.current !== refreshVersion || transitioning.current || recoveryRef.current) return;
    const requestVersion = ++refreshGeneration.current;
    const current = await sessionApi.current();
    if (!mounted.current || transitioning.current || recoveryRef.current || sessionRef.current?.user.id !== refreshIdentity || generation.current !== refreshVersion || refreshGeneration.current !== requestVersion) return;
    setSession(current.authenticated ? current : null);
  }, [refreshIdentity, refreshVersion, setSession]);

  const value = useMemo(
    () => ({ loading, session, recovery, retryRecovery, sessionEpoch, signIn, signOut, refresh }),
    [loading, session, recovery, retryRecovery, sessionEpoch, signIn, signOut, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

/** Convenience for screens that are only reachable when signed in. */
export function useRequiredSession() {
  const { session } = useAuth();
  return session;
}
