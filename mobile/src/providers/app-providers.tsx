import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { AuthProvider, useAuth } from "@/auth/auth-context";
import { ApiError } from "@/api/envelope";
import { ThemeProvider } from "@/theme/ThemeContext";
import { FeedLayoutProvider } from "@/theme/FeedLayoutContext";

/**
 * App-level providers.
 *
 * React Query owns all server state; the auth context owns identity. They are
 * composed here so screens only ever import the hooks they need.
 */

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Native apps are expected to feel instant on revisit: serve cached data
        // immediately, revalidate in the background, and keep unused data around
        // so navigating back never shows a spinner.
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        retry: (failureCount, error) => {
          // Never retry auth/permission failures — retrying a 401 just delays
          // the login redirect the user needs to see.
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
            return false;
          }
          return failureCount < 2;
        },
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

function SessionQueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);

  useEffect(() => () => {
    // Mutations cannot be undone once sent. Their late callbacks retain this
    // retired client, never the next session's cache.
    void client.cancelQueries();
    client.clear();
  }, [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function AccountQueryProvider({ children }: { children: ReactNode }) {
  const { sessionEpoch } = useAuth();
  // Remount screens as well as the cache so local private state cannot survive
  // a batched sign-out/sign-in, including logging back into the same account.
  return <SessionQueryProvider key={sessionEpoch}>{children}</SessionQueryProvider>;
}

export function AppProviders({ children }: { children: ReactNode }) {

  /**
   * Ties React Query's focus notion to app foreground/background so switching
   * back to the app revalidates, but pulling it out of the app switcher does
   * not keep polling.
   */
  useEffect(() => {
    const updateFocus = (status: AppStateStatus) => {
      if (status === "active" || status === "background" || status === "inactive") {
        focusManager.setFocused(status === "active");
      }
    };
    const subscription = AppState.addEventListener("change", updateFocus);
    // A native surface can be recreated in the same JS runtime after the host
    // already resumed. Reconcile the singleton before waiting for another event.
    updateFocus(AppState.currentState);
    return () => subscription.remove();
  }, []);

  return (
    <ThemeProvider>
      <FeedLayoutProvider>
        <AuthProvider>
          <AccountQueryProvider>{children}</AccountQueryProvider>
        </AuthProvider>
      </FeedLayoutProvider>
    </ThemeProvider>
  );
}
