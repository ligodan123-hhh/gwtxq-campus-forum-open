import { AppIcon } from "@/components/AppIcon";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";

import { authApi } from "@/api/endpoints";
import { ApiError } from "@/api/envelope";
import { useAuth } from "@/auth/auth-context";
import { keyboardAppearance } from "@/lib/haptics";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";

/**
 * Verify the signed-in user's email address. Requests a 6-digit code (the same
 * `/auth/resend` + `/auth/verify` path the web uses) and refreshes the session
 * afterwards so the verified state propagates immediately.
 */
export function VerifyEmailScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);
  const { session, refresh } = useAuth();

  const email = session?.user.email ?? "";
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function requestCode() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await authApi.resend({ email });
      setSent(true);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!/^\d{6}$/.test(code) || busy) return;
    setBusy(true);
    setError(null);
    try {
      await authApi.verify({ email, code });
      await refresh();
      setDone(true);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <View style={[styles.center, { paddingTop: insets.top + spacing.xxl }]}>
        <AppIcon name="checkmark-circle-outline" size={56} color={colors.brand} />
        <Text style={styles.doneTitle}>邮箱已验证</Text>
        <Text style={styles.doneSubtitle}>你的账号现在可以用完整功能了。</Text>
        <Pressable
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [styles.submit, styles.doneButton, pressed && styles.submitPressed]}
        >
          <Text style={styles.submitLabel}>完成</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: insets.bottom + spacing.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>验证邮箱</Text>
        <Text style={styles.subtitle}>
          验证码将发送到 <Text style={styles.email}>{email}</Text>。
        </Text>

        {sent ? (
          <>
            <View style={styles.field}>
              <Text style={styles.label}>验证码</Text>
              <TextInput
                value={code}
                onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                placeholder="000000"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                keyboardAppearance={keyboard}
                style={[styles.input, styles.codeInput]}
                maxLength={6}
                returnKeyType="done"
                onSubmitEditing={confirm}
              />
            </View>
            <Pressable
              onPress={confirm}
              disabled={!/^\d{6}$/.test(code) || busy}
              style={({ pressed }) => [
                styles.submit,
                !/^\d{6}$/.test(code) || busy ? styles.submitDisabled : null,
                pressed && styles.submitPressed,
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.textInverse} />
              ) : (
                <Text style={styles.submitLabel}>验证</Text>
              )}
            </Pressable>
            <Pressable onPress={requestCode} hitSlop={8} style={styles.linkRow} disabled={busy}>
              <Text style={styles.link}>重新发送验证码</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            onPress={requestCode}
            disabled={busy}
            style={({ pressed }) => [styles.submit, pressed && styles.submitPressed]}
          >
            {busy ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <Text style={styles.submitLabel}>发送验证码</Text>
            )}
          </Pressable>
        )}

        {error ? (
          <View style={styles.errorBox}>
            <AppIcon name="alert-circle-outline" size={15} color={colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function messageOf(error: unknown) {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "操作失败，请稍后重试。";
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: "center", paddingHorizontal: spacing.xl, backgroundColor: colors.background },
  container: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl },
  title: { fontSize: fontSize.headline, fontWeight: "700", color: colors.text },
  subtitle: { marginTop: spacing.sm, fontSize: fontSize.footnote, color: colors.textSecondary, lineHeight: 20 },
  email: { color: colors.text, fontWeight: "600" },
  field: { marginTop: spacing.xl },
  label: { fontSize: fontSize.footnote, color: colors.textSecondary, marginBottom: spacing.sm, fontWeight: "500" },
  input: {
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.bodyLarge,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  codeInput: { letterSpacing: 6, fontSize: fontSize.large, textAlign: "center" },
  submit: {
    marginTop: spacing.xl,
    height: 50,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
  },
  submitPressed: { backgroundColor: colors.brandPressed },
  submitDisabled: { backgroundColor: colors.borderStrong },
  submitLabel: { color: colors.textInverse, fontSize: fontSize.bodyLarge, fontWeight: "600" },
  linkRow: { marginTop: spacing.lg, alignItems: "center" },
  link: { color: colors.brand, fontSize: fontSize.body, fontWeight: "600" },
  errorBox: {
    marginTop: spacing.lg,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
  },
  errorText: { flex: 1, color: colors.danger, fontSize: fontSize.footnote, lineHeight: 20 },
  doneTitle: { marginTop: spacing.lg, fontSize: fontSize.headline, fontWeight: "700", color: colors.text },
  doneSubtitle: { marginTop: spacing.sm, fontSize: fontSize.footnote, color: colors.textSecondary },
  doneButton: { width: "100%", marginTop: spacing.xxl },
  });
}
