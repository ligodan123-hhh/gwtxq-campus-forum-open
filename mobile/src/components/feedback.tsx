import { AppIcon } from "@/components/AppIcon";
import { useEffect, useState } from "react";
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * Global imperative feedback (2.2 polish).
 *
 * Replaces the OS `Alert.alert`:
 *   - `toast(...)`   -> lightweight bottom toast (success/error/info)
 *   - `confirm(...)` -> centered modern Dialog (scale+fade, primary/danger)
 *
 * Mount <FeedbackHost/> once near the app root. Call sites import `toast` /
 * `confirm` and fire-and-forget; `confirm` resolves to true/false.
 */

type ToastTone = "success" | "error" | "info";
type ToastState = { visible: boolean; tone: ToastTone; message: string };

type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

type ConfirmState = (ConfirmOptions & { resolve: (ok: boolean) => void }) | null;

let setToastState: ((s: ToastState) => void) | null = null;
let setConfirmState: ((s: ConfirmState) => void) | null = null;

export function toast(message: string, tone: ToastTone = "info") {
  setToastState?.({ visible: true, tone, message });
}

export function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    setConfirmState?.({ ...options, resolve });
  });
}

export function FeedbackHost() {
  const colors = useColors();
  const [toastState, setLocalToast] = useState<ToastState>({
    visible: false,
    tone: "info",
    message: "",
  });
  const [confirmState, setLocalConfirm] = useState<ConfirmState>(null);

  useEffect(() => {
    setToastState = (s) => setLocalToast(s);
    setConfirmState = (s) => setLocalConfirm(s);
    return () => {
      setToastState = null;
      setConfirmState = null;
    };
  }, []);

  useEffect(() => {
    if (!toastState.visible) return;
    const t = setTimeout(() => setLocalToast((s) => ({ ...s, visible: false })), 2500);
    return () => clearTimeout(t);
  }, [toastState.visible]);

  const toastAccent =
    toastState.tone === "success"
      ? colors.success
      : toastState.tone === "error"
        ? colors.danger
        : colors.brand;
  const toastIcon =
    toastState.tone === "success"
      ? "checkmark-circle"
      : toastState.tone === "error"
        ? "close-circle"
        : "information-circle";

  return (
    <>
      {toastState.visible ? (
        <Modal transparent visible animationType="fade" statusBarTranslucent>
          <View style={styles.toastRoot} pointerEvents="box-none">
            <View style={[styles.toastCard, { backgroundColor: "rgba(20,20,20,0.92)" }]}>
              <AppIcon name={toastIcon} size={18} color={toastAccent} />
              <Text style={styles.toastText} numberOfLines={2}>
                {toastState.message}
              </Text>
            </View>
          </View>
        </Modal>
      ) : null}
      {confirmState ? (
        <ConfirmDialog
          options={confirmState}
          colors={colors}
          onResult={(ok) => {
            confirmState.resolve(ok);
            setLocalConfirm(null);
          }}
        />
      ) : null}
    </>
  );
}

function ConfirmDialog({
  options,
  colors,
  onResult,
}: {
  options: ConfirmOptions;
  colors: ReturnType<typeof useColors>;
  onResult: (ok: boolean) => void;
}) {
  const [scale] = useState(new Animated.Value(0.9));
  const [fade] = useState(new Animated.Value(0));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(scale, {
        toValue: 1,
        duration: 250,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(fade, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scale, fade]);

  const danger = options.danger ?? false;
  const primaryBg = danger ? colors.danger : colors.brand;

  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={() => onResult(false)}>
      <Animated.View style={[styles.backdrop, { opacity: fade }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => onResult(false)} />
        <Animated.View
          style={[
            styles.card,
            { backgroundColor: colors.surface, opacity: fade, transform: [{ scale }] },
          ]}
        >
          <Text style={[styles.title, { color: colors.text }]}>{options.title}</Text>
          {options.message ? (
            <Text style={[styles.message, { color: colors.textSecondary }]}>{options.message}</Text>
          ) : null}
          <View style={styles.btnRow}>
            <Pressable
              onPress={() => onResult(false)}
              style={({ pressed }) => [
                styles.btn,
                styles.btnSecondary,
                { borderColor: colors.border },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={[styles.btnText, { color: colors.textSecondary }]}>
                {options.cancelLabel ?? "取消"}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onResult(true)}
              style={({ pressed }) => [
                styles.btn,
                { backgroundColor: primaryBg },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={[styles.btnText, { color: colors.textInverse, fontWeight: "700" }]}>
                {options.confirmLabel ?? "确定"}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  toastRoot: { flex: 1, alignItems: "center", justifyContent: "flex-end", paddingBottom: 96 },
  toastCard: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "90%",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  toastText: { color: "#fff", fontSize: fontSize.body },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  card: { width: "85%", maxWidth: 400, borderRadius: 16, padding: spacing.lg },
  title: { fontSize: 16, fontWeight: "700" },
  message: { marginTop: spacing.sm, fontSize: 14, lineHeight: 21 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: spacing.lg },
  btn: { flex: 1, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  btnSecondary: { backgroundColor: "transparent", borderWidth: 1 },
  btnText: { fontSize: 14, fontWeight: "600" },
});
