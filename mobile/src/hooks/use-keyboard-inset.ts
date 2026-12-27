import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * Android 15+ 强制 edge-to-edge 后 `adjustResize` 不再缩小窗口，
 * KeyboardAvoidingView 的 android 分支（behavior=undefined）也不会让位，
 * 底部输入区会被键盘盖住。这里用键盘事件高度手动留出空间。
 * iOS 仍由 KeyboardAvoidingView 的 padding 处理，返回 0 避免双重让位。
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", (event) => {
      setInset(event.endCoordinates?.height ?? 0);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => setInset(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return inset;
}
