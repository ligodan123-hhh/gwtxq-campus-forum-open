import { useEffect } from "react";
import { View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { RootStackParamList } from "@/navigation/types";
import { useColors } from "@/theme/ThemeContext";

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * The publish entry in the tab bar is an action, not a destination: selecting it
 * opens the composer modally and leaves the user on the tab they came from.
 */
export function ComposeLauncherScreen() {
  const navigation = useNavigation<Nav>();
  const colors = useColors();

  useEffect(() => {
    // The tab layer also registers a route named "Compose" (this launcher), so
    // a plain navigate("Compose") resolves to THIS screen and the composer
    // modal never opens. Address the parent (root stack) explicitly instead.
    navigation.getParent<Nav>()?.navigate("Compose");
  }, [navigation]);

  return <View style={{ flex: 1, backgroundColor: colors.background }} />;
}
