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

type Step = "email" | "code" | "profile";

/**
 * Registration, mirroring the web product's email-verification flow:
 *   email → 6-digit code → profile (handle/nickname/password).
 *
 * The proof token is carried in memory (returned by /auth/verify) because the
 * native client has no cookie jar; the server accepts it via `proofToken`.
 * After the account is created we sign in immediately so the user lands in the
 * app signed-in rather than being dropped back on the login form.
 */
export function RegisterScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);
  const { signIn } = useAuth();

  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [proofToken, setProofToken] = useState("");
  const [code, setCode] = useState("");
  const [handle, setHandle] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestCode() {
    const trimmed = email.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await authApi.register(trimmed);
      setChallengeId(result.challengeId);
      setStep("code");
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode() {
    if (!/^\d{6}$/.test(code) || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await authApi.verify({ email: email.trim(), code, challengeId });
      if (result.proofToken) setProofToken(result.proofToken);
      setStep("profile");
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await authApi.resend({ email: email.trim(), challengeId });
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    const h = handle.trim().toLowerCase();
    const n = nickname.trim();
    if (!h || !n || password.length < 8 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await authApi.registerComplete({
        challengeId,
        password,
        handle: h,
        nickname: n,
        proofToken,
      });
      // Establish the mobile session from the fresh credentials so the app
      // switches straight into the signed-in shell.
      await signIn(h, password);
    } catch (caught) {
      // The account may already exist even if auto sign-in failed; surface the
      // server copy and let the user fall back to the login form.
      setError(messageOf(caught));
      setBusy(false);
    }
  }

  const title = step === "email" ? "注册" : step === "code" ? "验证邮箱" : "完善资料";

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: insets.bottom + spacing.xl },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>{title}</Text>

        {step === "email" ? (
          <>
            <Text style={styles.subtitle}>输入你的邮箱，我们会发送一封 6 位验证码邮件。</Text>
            <Field label="邮箱">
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
            </Field>
            <Submit
              disabled={email.trim().length === 0 || busy}
              busy={busy}
              label="发送验证码"
              onPress={requestCode}
            />
          </>
        ) : null}

        {step === "code" ? (
          <>
            <Text style={styles.subtitle}>
              验证码已发送到 {email}，请输入 6 位数字验证码。
            </Text>
            <Field label="验证码">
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
                onSubmitEditing={submitCode}
              />
            </Field>
            <Submit
              disabled={!/^\d{6}$/.test(code) || busy}
              busy={busy}
              label="下一步"
              onPress={submitCode}
            />
            <Pressable onPress={resendCode} hitSlop={8} style={styles.linkRow} disabled={busy}>
              <Text style={styles.link}>重新发送验证码</Text>
            </Pressable>
          </>
        ) : null}

        {step === "profile" ? (
          <>
            <Text style={styles.subtitle}>最后一步，设置你的账号信息。</Text>
            <Field label="用户名">
              <TextInput
                value={handle}
                onChangeText={(value) => setHandle(value.replace(/[^a-zA-Z0-9_-]/g, ""))}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="3–24 位字母、数字或下划线"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
              />
            </Field>
            <Field label="昵称">
              <TextInput
                value={nickname}
                onChangeText={(value) => setNickname(value.slice(0, 30))}
                placeholder="你的昵称"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
              />
            </Field>
            <Field label="密码（至少 8 位）">
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                textContentType="newPassword"
                placeholder="设置登录密码"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
              />
            </Field>
            <Submit
              disabled={handle.trim().length < 3 || nickname.trim().length === 0 || password.length < 8 || busy}
              busy={busy}
              label="完成注册"
              onPress={finish}
            />
          </>
        ) : null}

        {error ? (
          <View style={styles.errorBox}>
            <AppIcon name="alert-circle-outline" size={15} color={colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable onPress={() => navigation.goBack()} hitSlop={8} style={styles.linkRow}>
          <Text style={styles.link}>已有账号？返回登录</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function Submit({
  label,
  onPress,
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  busy: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.submit,
        disabled && styles.submitDisabled,
        pressed && !disabled && styles.submitPressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors.textInverse} />
      ) : (
        <Text style={styles.submitLabel}>{label}</Text>
      )}
    </Pressable>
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
  container: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl },
  title: { fontSize: fontSize.headline, fontWeight: "700", color: colors.text },
  subtitle: {
    marginTop: spacing.sm,
    fontSize: fontSize.footnote,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  field: { marginTop: spacing.xl },
  label: {
    fontSize: fontSize.footnote,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
    fontWeight: "500",
  },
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
  });
}
