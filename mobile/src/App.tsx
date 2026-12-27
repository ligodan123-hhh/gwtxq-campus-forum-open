import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { FeedbackHost } from "@/components/feedback";
import { FontScaleBoundary } from "@/components/font-scale-boundary";
import { PlatformRuntimeBanner } from "@/components/platform-runtime-banner";
import { AppProviders } from "@/providers/app-providers";
import { RootNavigator } from "@/navigation/root-navigator";
import { useTheme } from "@/theme/ThemeContext";

// Hold the splash until auth has resolved, otherwise the login screen flashes
// for returning users before their session is confirmed.
void SplashScreen.preventAutoHideAsync();

export default function App() {
  useEffect(() => {
    // The navigator hides the splash once the auth probe settles; this timeout
    // is a safety net so a stuck probe can never trap the user on the splash.
    const timer = setTimeout(() => void SplashScreen.hideAsync(), 4_000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <AppProviders>
            <ThemedStatusBar />
            <PlatformRuntimeBanner />
            <FontScaleBoundary>
              <RootNavigator />
            </FontScaleBoundary>
            <FeedbackHost />
          </AppProviders>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Status bar follows the active theme: dark surfaces need light icons, light
 * surfaces need dark icons. Lives inside ThemeProvider so it re-renders on
 * toggle.
 */
function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? "light" : "dark"} />;
}
