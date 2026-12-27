import { AppIcon } from "@/components/AppIcon";
import { Image } from "expo-image";
import { useCallback, useRef, useState } from "react";
import {
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";

import { colors, fontSize, spacing } from "@/theme/tokens";
import type { RootStackParamList } from "@/navigation/types";

type ViewerRoute = RouteProp<RootStackParamList, "ImageViewer">;

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

/**
 * Full-screen image viewer.
 *
 * Horizontal paging with a live counter. Deliberately does not implement pinch
 * zoom: the round-one goal is reliable viewing, and a half-built gesture layer
 * would feel worse than none.
 */
export function ImageViewerScreen() {
  const { params } = useRoute<ViewerRoute>();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(params.index ?? 0);
  const initialIndex = useRef(params.index ?? 0).current;

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    setIndex(next);
  }, []);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<string>) => (
      <View style={styles.page}>
        <Image
          source={{ uri: item }}
          style={styles.image}
          contentFit="contain"
          transition={200}
        />
      </View>
    ),
    [],
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={params.urls}
        keyExtractor={(item, itemIndex) => `${item}-${itemIndex}`}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={initialIndex}
        getItemLayout={(_data, itemIndex) => ({
          length: SCREEN_WIDTH,
          offset: SCREEN_WIDTH * itemIndex,
          index: itemIndex,
        })}
        onMomentumScrollEnd={onScroll}
      />

      <Pressable
        onPress={() => navigation.goBack()}
        hitSlop={12}
        style={[styles.close, { top: insets.top + spacing.sm }]}
      >
        <AppIcon name="close" size={24} color={colors.textInverse} />
      </Pressable>

      {params.urls.length > 1 ? (
        <View style={[styles.counter, { bottom: insets.bottom + spacing.xl }]}>
          <Text style={styles.counterText}>
            {index + 1} / {params.urls.length}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  page: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  image: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT * 0.8 },
  close: {
    position: "absolute",
    left: spacing.lg,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
  },
  counter: {
    position: "absolute",
    alignSelf: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: 999,
    backgroundColor: colors.overlay,
  },
  counterText: { color: colors.textInverse, fontSize: fontSize.footnote, fontWeight: "600" },
});
