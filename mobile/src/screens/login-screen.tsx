import { useEffect, useState } from "react";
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
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { ApiError } from "@/api/envelope";
import { authApi } from "@/api/endpoints";
import { AppIcon } from "@/components/AppIcon";
import { useAuth } from "@/auth/auth-context";
import { keyboardAppearance } from "@/lib/haptics";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors, useTheme } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

type InlineSignup = { email: string; challengeId: string };

function looksLikeEmail(value: string) {
  return /^\S+@\S+\.\S+$/.test(value.trim());
}

function suggestedHandle(email: string) {
  const base = email.split("@")[0].toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 16) || "student";
  return `${base}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Sign-in.
 *
 * Calls the mobile login endpoint, whose validation, rate limiting and
 * account-state checks are identical to the web form — so error copy the server
 * returns (unverified email, password reset required, staff account) is shown
 * verbatim rather than being reinvented here.
 *
 * 登录失败时**不猜测邮箱是否已注册**：只提示「账号或密码不正确」，并给一个
 * 用户主动点击的「我是新同学，用 xxx 创建账号」入口。点了才发验证码、设置昵称
 * 与密码，完成后直接登录并进入大厅。
 */
export function LoginScreen() {
  const { signIn, recovery, retryRecovery } = useAuth();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const styles = useStyles();
  const keyboard = keyboardAppearance(isDark);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [signupOffer, setSignupOffer] = useState<string | null>(null);

  const [signup, setSignup] = useState<InlineSignup | null>(null);
  const [signupCode, setSignupCode] = useState("");
  const [signupName, setSignupName] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupNotice, setSignupNotice] = useState("");
  const [signupError, setSignupError] = useState<string | null>(null);
  const [signupBusy, setSignupBusy] = useState(false);
  const [signupResentAt, setSignupResentAt] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const resendSecondsLeft = Math.max(0, 60 - Math.floor((now - signupResentAt) / 1000));

  const canSubmit = identifier.trim().length > 0 && password.length > 0 && !submitting && !retrying && !signup;

  async function handleRecovery() {
    if (retrying || submitting) return;
    setRetrying(true);
    setError(null);
    try { await retryRecovery(); }
    catch { setError("暂时无法恢复登录状态，请稍后重试。"); }
    finally { setRetrying(false); }
  }

  function signupFailureMessage(caught: unknown) {
    if (caught instanceof ApiError) {
      const retryAfter = Number(caught.details?.retryAfterSeconds ?? 0);
      if (caught.code === "rate_limited" && retryAfter > 0) {
        const wait = Math.max(1, Math.ceil(retryAfter / 60));
        return `验证码发送太频繁了，请等 ${wait} 分钟再试，或直接用密码登录已有账号。`;
      }
      if (caught.code === "email_delivery_failed") {
        return "验证码没能发出去，请稍后再试，或换一个邮箱地址。";
      }
      return caught.message;
    }
    if (caught instanceof Error && caught.message) return caught.message;
    return "暂时无法发送验证码，请稍后重试。";
  }

  async function beginInlineSignup(email: string) {
    setSignupBusy(true);
    setSignupError(null);
    setError(null);
    try {
      const result = await authApi.register(email);
      setSignup({ email: result.email ?? email, challengeId: result.challengeId });
      setSignupName((result.email ?? email).split("@")[0].slice(0, 20));
      setSignupResentAt(Date.now());
      setSignupNotice(`验证码已发到 ${result.email ?? email}，填好验证码和密码就能创建账号。如果这个邮箱其实已有账号，下一步会提示你直接登录。`);
      return true;
    } catch (caught) {
      // 关键：注册请求失败时 signup 仍是 null，验证面板不会渲染，
      // 所以错误必须写进主表单的错误区，否则用户点「登录」后看不到任何反应。
      setError(signupFailureMessage(caught));
      return false;
    } finally {
      setSignupBusy(false);
    }
  }

  async function completeInlineSignup() {
    if (!signup) return;
    if (signupCode.length !== 6) { setSignupError("请输入邮件里的六位验证码。"); return; }
    if (signupPassword.length < 8) { setSignupError("密码至少需要 8 位。"); return; }
    setSignupBusy(true);
    setSignupError(null);
    try {
      const verified = await authApi.verify({ email: signup.email, code: signupCode, challengeId: signup.challengeId });
      if (!verified.registrationReady) {
        setSignupError("这次注册还差一步，请重新获取验证码后再试。");
        return;
      }
      await authApi.registerComplete({
        challengeId: signup.challengeId,
        handle: suggestedHandle(signup.email),
        nickname: signupName.trim() || signup.email.split("@")[0],
        password: signupPassword,
        proofToken: verified.proofToken,
      });
      await signIn(signup.email, signupPassword);
    } catch (caught) {
      setSignupError(
        caught instanceof ApiError || caught instanceof Error
          ? caught.message
          : "创建账号失败，请稍后重试。",
      );
    } finally {
      setSignupBusy(false);
    }
  }

  async function resendSignupCode() {
    if (!signup || signupBusy || resendSecondsLeft > 0) return;
    setSignupBusy(true);
    setSignupError(null);
    try {
      const result = await authApi.register(signup.email);
      setSignup({ email: result.email ?? signup.email, challengeId: result.challengeId });
      setSignupResentAt(Date.now());
      setSignupNotice("新的验证码已发出，请查看邮箱（也看一眼垃圾邮件）。");
    } catch (caught) {
      setSignupError(signupFailureMessage(caught));
    } finally {
      setSignupBusy(false);
    }
  }

  async function handleSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await signIn(identifier.trim(), password);
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "invalid_credentials" && looksLikeEmail(identifier)) {
        setSignupOffer(identifier.trim().toLowerCase());
        setError("账号或密码不正确。可以点「忘记密码」重设，或者用下方「我是新同学」创建账号。");
        return;
      }
      setError(
        caught instanceof ApiError || caught instanceof Error
          ? caught.message
          : "登录失败，请稍后重试。",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + spacing.xxl, paddingBottom: insets.bottom + spacing.xl },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.brandRow}>
          <View style={styles.brandMark} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <AppIcon name="chatbubbles-outline" size={22} color={colors.brandForeground} />
          </View>
          <View style={styles.brandCopy}>
            <Text style={styles.brand}>校园同学圈</Text>
            <Text style={styles.brandCaption}>校园社区</Text>
          </View>
        </View>

        <View style={styles.intro}>
          <Text style={styles.title}>{signup ? "第一次来？几步就能进" : "欢迎回来"}</Text>
          <Text style={styles.subtitle}>
            {signup
              ? `验证 ${signup.email}，设置昵称和密码后直接进入。`
              : "用你的账号登录，和同学一起聊校园。"}
          </Text>
        </View>

        <View style={styles.formHeading}>
          <Text style={styles.formTitle}>{signup ? "验证并创建账号" : "账号登录"}</Text>
          <View style={styles.headingLine} />
        </View>

        {!signup ? (
          <View style={styles.pillBox}>
            <Text style={styles.pillText}>
              第一次来也不用先注册：填邮箱和密码点「登录」；没有账号时，点下方「我是新同学」创建。
            </Text>
          </View>
        ) : null}

        {recovery && !signup ? (
          <View style={styles.errorBox} accessibilityRole="alert">
            <Text style={styles.errorText}>
              {recovery === "revocation"
                ? "暂时无法完成上次会话的安全处理，请检查网络后重试。"
                : recovery === "session"
                  ? "暂时无法确认登录状态，请检查网络后重试。"
                  : recovery === "logout-volatile"
                    ? "退出尚未完成，无法安全保存退出状态。请检查网络和设备存储后重试，完成前不要关闭或重启应用。"
                    : recovery === "logout-storage"
                      ? "暂时无法确认设备上的会话安全状态，请检查设备存储后重试。"
                      : recovery === "logout-missing"
                        ? "无法确认上次退出：设备缺少可用的会话凭据，重试可能无法恢复。暂时无法在此设备切换账号。"
                        : "退出尚未完成，请检查网络和设备存储后重试。"}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: retrying || submitting, busy: retrying }}
              disabled={retrying || submitting}
              onPress={handleRecovery}
              style={styles.forgotLink}
            >
              <Text style={styles.link}>{retrying ? "正在重试…" : recovery.startsWith("logout") ? "重试" : "重试恢复"}</Text>
            </Pressable>
          </View>
        ) : null}

        {signup ? (
          <>
            {signupNotice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>{signupNotice}</Text>
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>六位验证码</Text>
              <TextInput
                testID="login.signupCode"
                accessibilityLabel="六位验证码"
                value={signupCode}
                onChangeText={(value) => setSignupCode(value.replace(/\D/g, ""))}
                keyboardType="number-pad"
                maxLength={6}
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                placeholder="000000"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                selectionColor={colors.brand}
                keyboardAppearance={keyboard}
                style={[styles.input, styles.codeInput]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: signupBusy || resendSecondsLeft > 0 }}
                onPress={resendSignupCode}
                disabled={signupBusy || resendSecondsLeft > 0}
                style={styles.resendRow}
              >
                <Text style={[styles.link, (signupBusy || resendSecondsLeft > 0) && styles.linkMuted]}>
                  {resendSecondsLeft > 0 ? `${resendSecondsLeft} 秒后可重新发送` : "没收到？重新发送验证码"}
                </Text>
              </Pressable>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>昵称</Text>
              <TextInput
                testID="login.signupName"
                accessibilityLabel="昵称"
                value={signupName}
                onChangeText={setSignupName}
                maxLength={30}
                placeholder="同学怎么称呼你"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                selectionColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>设置密码</Text>
              <TextInput
                testID="login.signupPassword"
                accessibilityLabel="设置密码"
                value={signupPassword}
                onChangeText={setSignupPassword}
                secureTextEntry
                textContentType="newPassword"
                placeholder="至少 8 位"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                selectionColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
              />
            </View>

            {signupError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{signupError}</Text>
              </View>
            ) : null}

            <Pressable
              testID="login.signupSubmit"
              accessibilityRole="button"
              accessibilityState={{ disabled: signupBusy, busy: signupBusy }}
              accessibilityLabel={signupBusy ? "正在创建账号" : "验证并进入同学圈"}
              onPress={completeInlineSignup}
              disabled={signupBusy}
              style={({ pressed }) => [
                styles.submit,
                signupBusy && styles.submitDisabled,
                pressed && !signupBusy && styles.submitPressed,
              ]}
            >
              {signupBusy ? (
                <ActivityIndicator color={colors.textSecondary} />
              ) : (
                <Text style={[styles.submitLabel, signupBusy && styles.submitLabelDisabled]}>验证并进入同学圈</Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSignup(null);
                setSignupCode("");
                setSignupPassword("");
                setSignupError(null);
                setSignupNotice("");
              }}
              disabled={signupBusy}
              style={styles.forgotLink}
            >
              <Text style={styles.link}>我已经有账号，返回登录</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.field}>
              <Text style={styles.label}>邮箱或用户名</Text>
              <TextInput
                testID="login.identifier"
                accessibilityLabel="邮箱或用户名"
                value={identifier}
                onChangeText={setIdentifier}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="username"
                placeholder="例如 name@example.invalid"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                selectionColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
                returnKeyType="next"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>密码</Text>
              <TextInput
                testID="login.password"
                accessibilityLabel="密码"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                textContentType="password"
                placeholder="请输入密码"
                placeholderTextColor={colors.textTertiary}
                cursorColor={colors.brand}
                selectionColor={colors.brand}
                keyboardAppearance={keyboard}
                style={styles.input}
                returnKeyType="go"
                onSubmitEditing={handleSubmit}
              />
            </View>

            <Pressable
              onPress={() => navigation.navigate("ForgotPassword")}
              accessibilityRole="button"
              style={styles.forgotLink}
            >
              <Text style={styles.link}>忘记密码</Text>
            </Pressable>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {signupOffer ? (
              <Pressable
                testID="login.signupOffer"
                accessibilityRole="button"
                accessibilityLabel={`我是新同学，用 ${signupOffer} 创建账号`}
                accessibilityState={{ disabled: signupBusy }}
                onPress={() => void beginInlineSignup(signupOffer)}
                disabled={signupBusy}
                style={({ pressed }) => [
                  styles.signupOffer,
                  pressed && !signupBusy && styles.signupOfferPressed,
                ]}
              >
                <Text style={styles.signupOfferText}>
                  {signupBusy ? "正在发送验证码…" : `我是新同学，用 ${signupOffer} 创建账号`}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              testID="login.submit"
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSubmit, busy: submitting }}
              accessibilityLabel={submitting ? "登录中" : "登录"}
              onPress={handleSubmit}
              disabled={!canSubmit}
              style={({ pressed }) => [
                styles.submit,
                !canSubmit && styles.submitDisabled,
                pressed && canSubmit && styles.submitPressed,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={colors.textSecondary} />
              ) : (
                <Text style={[styles.submitLabel, !canSubmit && styles.submitLabelDisabled]}>登录</Text>
              )}
            </Pressable>

            <Text style={styles.hint}>
              第一次来？填邮箱和密码点「登录」；登录失败后点「我是新同学」即可创建账号。
            </Text>

            <View style={styles.registerRow}>
              <Text style={styles.registerPrompt}>想先看看注册流程？</Text>
              <Pressable
                onPress={() => navigation.navigate("Register")}
                accessibilityRole="button"
                style={styles.registerLink}
              >
                <Text style={styles.link}>注册账号</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    flex: { flex: 1, backgroundColor: colors.background },
    container: { paddingHorizontal: spacing.xl },
    brandRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
    brandMark: {
      width: 44,
      height: 44,
      borderRadius: radius.lg,
      backgroundColor: colors.brand,
      alignItems: "center",
      justifyContent: "center",
    },
    brandCopy: { flex: 1 },
    brand: { fontSize: fontSize.title, fontWeight: "700", color: colors.text },
    brandCaption: { marginTop: spacing.xxs, fontSize: fontSize.caption, color: colors.textSecondary },
    intro: { marginTop: spacing.xxxl },
    title: { fontSize: fontSize.h1, fontWeight: "700", color: colors.text },
    subtitle: { marginTop: spacing.sm, fontSize: fontSize.body, color: colors.textSecondary, lineHeight: 23 },
    formHeading: { marginTop: spacing.xxl, flexDirection: "row", alignItems: "center", gap: spacing.md },
    formTitle: { fontSize: fontSize.body, fontWeight: "700", color: colors.text },
    headingLine: { flex: 1, height: 1, backgroundColor: colors.border },
    field: { marginTop: spacing.lg },
    label: { fontSize: fontSize.footnote, color: colors.textSecondary, marginBottom: spacing.sm, fontWeight: "600" },
    input: {
      minHeight: 54,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md + 2,
      paddingVertical: spacing.md,
      fontSize: fontSize.bodyLarge,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    pillBox: {
      marginTop: spacing.lg,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: `${colors.brand}33`,
      backgroundColor: colors.brandSoft,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    pillText: { color: colors.text, fontSize: fontSize.footnote, lineHeight: 20 },
    codeInput: { textAlign: "center", letterSpacing: 8, fontSize: fontSize.h1 },
    forgotLink: { minHeight: 44, alignSelf: "flex-end", justifyContent: "center" },
    noticeBox: {
      marginTop: spacing.lg,
      padding: spacing.md,
      borderRadius: radius.md,
      backgroundColor: colors.brandSoft,
    },
    noticeText: { color: colors.text, fontSize: fontSize.footnote, lineHeight: 20 },
    errorBox: {
      marginTop: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    errorText: { color: colors.danger, fontSize: fontSize.footnote },
    signupOffer: {
      marginTop: spacing.sm,
      minHeight: 48,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    signupOfferPressed: { backgroundColor: colors.brandSoft },
    signupOfferText: {
      color: colors.brand,
      fontSize: fontSize.footnote,
      fontWeight: "600",
      textAlign: "center",
    },
    submit: {
      marginTop: spacing.sm,
      minHeight: 52,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      backgroundColor: colors.brand,
      alignItems: "center",
      justifyContent: "center",
    },
    submitPressed: { backgroundColor: colors.brandPressed },
    submitDisabled: { backgroundColor: colors.borderStrong },
    submitLabel: { color: colors.brandForeground, fontSize: fontSize.bodyLarge, fontWeight: "600" },
    submitLabelDisabled: { color: colors.textSecondary },
    hint: { marginTop: spacing.md, fontSize: fontSize.footnote, color: colors.textSecondary, lineHeight: 20, textAlign: "center" },
    registerRow: {
      marginTop: spacing.xl,
      paddingTop: spacing.md,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      alignItems: "center",
    },
    registerPrompt: { color: colors.textSecondary, fontSize: fontSize.body },
    registerLink: { minHeight: 44, justifyContent: "center" },
    link: { color: colors.brand, fontSize: fontSize.body, fontWeight: "600" },
    resendRow: { marginTop: spacing.xs, minHeight: 44, justifyContent: "center", alignSelf: "center" },
    linkMuted: { color: colors.textSecondary, fontWeight: "500" },
  });
}
