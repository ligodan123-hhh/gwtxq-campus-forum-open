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
import { keyboardAppearance } from "@/lib/haptics";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";

/**
 * Forgot password: request a reset code by email, then set a new password with
 * the 6-digit code. Mirrors the web `/auth/reset` request/confirm contract.
 */
export function ForgotPasswordScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);

  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function requestCode() {
    const trimmed = email.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await authApi.reset({ action: "request", email: trimmed });
      setStep("code");
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!/^\d{6}$/.test(code) || password.length < 8 || busy) return;
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致，请重新确认。");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.reset({ action: "confirm", email: email.trim(), code, password });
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
        <Text style={styles.doneTitle}>密码已重置</Text>
        <Text style={styles.doneSubtitle}>现在可以用新密码登录了。</Text>
        <Pressable
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [styles.submit, styles.doneButton, pressed && styles.submitPressed]}
        >
          <Text style={styles.submitLabel}>返回登录</Text>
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
        <Text style={styles.title}>找回密码</Text>

        {step === "email" ? (
          <>
            <Text style={styles.subtitle}>输入注册邮箱，我们会发送一封 6 位验证码邮件。</Text>
            <View style={styles.field}>
              <Text style={styles.label}>邮箱</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                placeholder="name@example.invalid"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
                returnKeyType="next"
                onSubmitEditing={requestCode}
              />
            </View>
            <Pressable
              onPress={requestCode}
              disabled={email.trim().length === 0 || busy}
              style={({ pressed }) => [
                styles.submit,
                email.trim().length === 0 || busy ? styles.submitDisabled : null,
                pressed && styles.submitPressed,
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.textInverse} />
              ) : (
                <Text style={styles.submitLabel}>发送验证码</Text>
              )}
            </Pressable>
          </>
        ) : null}

        {step === "code" ? (
          <>
            <Text style={styles.subtitle}>
              验证码已发送到 {email}，请输入并设置新密码。
            </Text>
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
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>新密码（至少 8 位）</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                textContentType="newPassword"
                placeholder="设置新密码"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>再输一次新密码</Text>
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                textContentType="newPassword"
                placeholder="再次输入新密码"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
              />
              <Text style={styles.hint}>
                两次输入必须一致；建议用英文和数字，避免中文输入法或自动填充导致打错。
              </Text>
            </View>
            <Pressable
              onPress={confirm}
              disabled={!/^\d{6}$/.test(code) || password.length < 8 || password !== confirmPassword || busy}
              style={({ pressed }) => [
                styles.submit,
                !/^\d{6}$/.test(code) || password.length < 8 || password !== confirmPassword || busy ? styles.submitDisabled : null,
                pressed && styles.submitPressed,
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.textInverse} />
              ) : (
                <Text style={styles.submitLabel}>重置密码</Text>
              )}
            </Pressable>
          </>
        ) : null}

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
  field: { marginTop: spacing.xl },
  label: { fontSize: fontSize.footnote, color: colors.textSecondary, marginBottom: spacing.sm, fontWeight: "500" },
  hint: { marginTop: spacing.sm, fontSize: fontSize.caption, color: colors.textTertiary, lineHeight: 18 },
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
