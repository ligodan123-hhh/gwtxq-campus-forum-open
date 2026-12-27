import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { FloatingTabBar } from "@/components/floating-tab-bar";
import { useUnreadBadge } from "@/hooks/use-unread-badge";
import { HomeScreen } from "@/screens/home-screen";
import { CirclesScreen } from "@/screens/circles-screen";
import { MessagesScreen } from "@/screens/messages-screen";
import { MeScreen } from "@/screens/me-screen";
import { ComposeLauncherScreen } from "@/screens/compose-launcher-screen";
import type { RootStackParamList, TabParamList } from "./types";

const Tab = createBottomTabNavigator<TabParamList>();

/**
 * Bottom tab bar — Web v2's full-width bar (legacy export FloatingTabBar).
 *
 * Structure is fixed at 大厅 / 圈子 / 发布 / 消息 / 我的 (the first tab mirrors
 * the web product's "大厅" naming for the home feed). The publish entry is
 * rendered as a raised filled brand circle so it reads as the primary action
 * rather than a fifth destination — but it is still a plain tab underneath,
 * because the composer must stay reachable through the same, already-verified
 * navigation path.
 */
export function TabNavigator() {
  const unread = useUnreadBadge();

  return (
    <Tab.Navigator
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: "大厅", tabBarButtonTestID: "tab-Home" }} />
      <Tab.Screen name="Circles" component={CirclesScreen} options={{ title: "圈子", tabBarButtonTestID: "tab-Circles" }} />
      <Tab.Screen
        name="Compose"
        component={ComposeLauncherScreen}
        listeners={({ navigation }) => ({
          // The publish tab is an action, not a destination. A plain tap would
          // focus this tab (the blank launcher) and React Navigation resolves
          // same-named routes in the nearest navigator first, so the composer
          // modal on the root stack must be addressed through its parent.
          // Preventing the default keeps the user on their current tab, so
          // dismissing the composer returns to where they were.
          tabPress: (e) => {
            e.preventDefault();
            navigation
              .getParent<NativeStackNavigationProp<RootStackParamList>>()
              ?.navigate("Compose");
          },
        })}
        options={{ title: "发布", tabBarButtonTestID: "tab-Compose" }}
      />
      <Tab.Screen
        name="Messages"
        component={MessagesScreen}
        options={{
          title: "消息",
          tabBarButtonTestID: "tab-Messages",
          tabBarBadge: unread > 0 ? (unread > 99 ? "99+" : unread) : undefined,
        }}
      />
      <Tab.Screen name="Me" component={MeScreen} options={{ title: "我的", tabBarButtonTestID: "tab-Me" }} />
    </Tab.Navigator>
  );
}
