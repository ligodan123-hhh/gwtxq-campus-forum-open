/**
 * Web / Node fallback for the JPush module.
 *
 * React Native resolves `jpush.native.ts` first (the real SDK glue). Web,
 * Storybook, Playwright bundling and Node-based contract tests resolve this
 * file instead, so the native package never enters those bundles — the SDK
 * imports `NativeModules` from react-native, which does not exist there.
 */
export function jpushAvailable(): boolean {
  return false;
}

export async function getJpushRegistrationId(_timeoutMs = 8_000): Promise<string | null> {
  return null;
}
