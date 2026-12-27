import { useLayoutEffect } from "react";
import { View } from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { ComposerSheet } from "@/components/composer-sheet";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ComposeRoute = RouteProp<RootStackParamList, "Compose">;

/**
 * 2.0 composer host.
 *
 * The composer is a bottom sheet (see ComposerSheet), not a full-page form. This
 * screen is mounted over a transparent root-stack modal so the sheet floats over
 * whatever tab the user was on; it owns no form state of its own — it just reads
 * deep-link / circle params and wires the close action to navigation.goBack().
 */
export function ComposeScreen() {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<ComposeRoute>();

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  return (
    <View style={{ flex: 1, backgroundColor: "transparent" }}>
      <ComposerSheet
        onClose={() => navigation.goBack()}
        initialCircleId={params?.circleId ?? null}
        initialCircleName={params?.circleName ?? null}
        initialKind={normalizeKind(params?.initialKind)}
        initialDraftId={params?.draftId ?? null}
        editPostId={params?.editPostId ?? null}
      />
    </View>
  );
}

/** Whitelist deep-linked kinds; anything unexpected falls back to 日常. */
function normalizeKind(
  value: string | undefined,
): "daily" | "market" | "buddy" | "lost" | "errand" | "skills" | "treehole" | null {
  switch (value) {
    case "market":
    case "buddy":
    case "lost":
    case "errand":
    case "skills":
    case "treehole":
      return value;
    default:
      return null;
  }
}
