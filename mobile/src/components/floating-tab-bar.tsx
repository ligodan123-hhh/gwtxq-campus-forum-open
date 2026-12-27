import { AppIcon } from "@/components/AppIcon";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { hapticMedium } from "@/lib/haptics";
import { elevation, fontSize, lineHeight } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

type IconName = string;

/**
 * Content bottom padding screens should leave above the navigation. The bar is
 * 64px tall plus the bottom inset; feed/list screens pad their
 * content container with `insets.bottom + TAB_BAR_CONTENT_PAD` so the last card
 * is never hidden behind the bar or raised publish action.
 */
export const TAB_BAR_DOCK_HEIGHT = 64;
export const TAB_BAR_CONTENT_PAD = 96;

const ICONS: Record<string, { active: IconName; inactive: IconName; label: string }> = {
  Home: { active: "home", inactive: "home-outline", label: "大厅" },
  Circles: { active: "people", inactive: "people-outline", label: "圈子" },
  Messages: { active: "chatbubbles", inactive: "chatbubbles-outline", label: "消息" },
  Me: { active: "person", inactive: "person-outline", label: "我的" },
};

/**
 * Web v2's full-width navigation with the native raised publish action.
 * Keep the existing export, routes, events and screen clearance so visual
 * alignment does not change navigation or saved screen state.
 */
export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();

  return (
    <View style={[styles.wrapper, { paddingBottom: insets.bottom + 4 }]} pointerEvents="box-none">
      <View style={styles.dock}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const color = focused ? colors.brand : colors.textTertiary;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              canPreventDefault: true,
              target: route.key,
            });
            if (!event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };
          const onLongPress = () => navigation.emit({ type: "tabLongPress", target: route.key });

          const label = String(options.title ?? ICONS[route.name]?.label ?? route.name);
          const testID = options.tabBarButtonTestID ?? `tab-${route.name}`;
          const a11yLabel = options.tabBarAccessibilityLabel ?? label;

          if (route.name === "Compose") {
            const onCompose = () => {
              // Medium tick on the primary publish action.
              hapticMedium();
              onPress();
            };
            return (
              <Pressable
                key={route.key}
                testID={testID}
                accessibilityRole="button"
                accessibilityLabel={a11yLabel}
                hitSlop={{ top: 12 }}
                onPress={onCompose}
                onLongPress={onLongPress}
                style={styles.centerSlot}
              >
                <View style={styles.publishCircle}>
                  <AppIcon name="add" size={28} color={colors.brandForeground} />
                </View>
                <Text style={styles.publishLabel} numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            );
          }

          const set = ICONS[route.name];
          const badge = options.tabBarBadge;
          return (
            <Pressable
              key={route.key}
              testID={testID}
              accessibilityRole="button"
              accessibilityLabel={a11yLabel}
              accessibilityState={{ selected: focused }}
              onPress={onPress}
              onLongPress={onLongPress}
              style={styles.slot}
            >
              <View>
                <AppIcon name={focused ? set?.active ?? "ellipse" : set?.inactive ?? "ellipse-outline"} size={23} color={color} />
                {badge !== undefined && badge !== null && badge !== "" ? (
                  <View style={styles.badgeWrap}>
                    <Text style={styles.badgeText} numberOfLines={1}>
                      {String(badge)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.label, focused && styles.labelActive]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 0,
    backgroundColor: colors.surface,
  },
  dock: {
    height: TAB_BAR_DOCK_HEIGHT,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  slot: { flex: 1, minHeight: TAB_BAR_DOCK_HEIGHT, alignSelf: "stretch", alignItems: "center", justifyContent: "center", gap: 2 },
  centerSlot: { flex: 1, minHeight: TAB_BAR_DOCK_HEIGHT, alignSelf: "stretch", alignItems: "center", justifyContent: "flex-end", paddingBottom: 4 },
  publishCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -22,
    marginBottom: 2,
    ...elevation.glow,
  },
  publishLabel: {
    fontSize: fontSize.tab,
    lineHeight: lineHeight.tab,
    fontWeight: "800",
    color: colors.brandInk,
  },
  label: {
    fontSize: fontSize.tab,
    lineHeight: lineHeight.tab,
    fontWeight: "600",
    color: colors.textTertiary,
  },
  labelActive: { color: colors.brand, fontWeight: "800" },
  badgeWrap: {
    position: "absolute",
    top: -7,
    right: -12,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: colors.dangerForeground, fontSize: 10, fontWeight: "800" },
});
}
