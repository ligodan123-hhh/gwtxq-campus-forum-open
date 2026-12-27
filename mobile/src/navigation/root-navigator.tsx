import { getApiBaseUrl } from "@/api/client";
import { NavigationContainer, DefaultTheme, DarkTheme, getStateFromPath, type InitialState, type LinkingOptions } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as Linking from "expo-linking";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { resolveNativeLinkState } from "@/lib/navigation";

import { useAuth } from "@/auth/auth-context";
import { PushBridge } from "@/components/push-bridge";
import { useTheme } from "@/theme/ThemeContext";
import { TabNavigator } from "./tab-navigator";
import { ComposeScreen } from "@/screens/compose-screen";
import { ConversationScreen } from "@/screens/conversation-screen";
import { CircleDetailScreen } from "@/screens/circle-detail-screen";
import { FeatureCircleScreen } from "@/screens/feature-circle-screen";
import { FeatureCircleDetailScreen } from "@/screens/feature-circle-detail-screen";
import { CollectionsScreen } from "@/screens/collections-screen";
import { FeedbackScreen } from "@/screens/feedback-screen";
import { EditProfileScreen } from "@/screens/edit-profile-screen";
import { BadgesScreen } from "@/screens/badges-screen";
import { GrowthRecordsScreen } from "@/screens/growth-records-screen";
import { BadgeDetailScreen } from "@/screens/badge-detail-screen";
import { TasksScreen } from "@/screens/tasks-screen";
import { CreatorAnalyticsScreen } from "@/screens/analytics-screen";
import { VerificationScreen } from "@/screens/verification-screen";
import { CampusVerificationHelpScreen } from "@/screens/campus-verification-help";
import { PrivacySettingsScreen } from "@/screens/privacy-screen";
import { BlockListScreen } from "@/screens/block-list-screen";
import { ForgotPasswordScreen } from "@/screens/forgot-password-screen";
import { ImageViewerScreen } from "@/screens/image-viewer-screen";
import { LoginScreen } from "@/screens/login-screen";
import { NewMessageScreen } from "@/screens/new-message-screen";
import { PostDetailScreen } from "@/screens/post-detail-screen";
import { WorkflowDetailScreen } from "@/screens/workflow-detail-screen";
import { ProfileScreen } from "@/screens/profile-screen";
import { RegisterScreen } from "@/screens/register-screen";
import { RelationshipsScreen } from "@/screens/relationships-screen";
import { ReportScreen } from "@/screens/report-screen";
import { SearchScreen } from "@/screens/search-screen";
import { SettingsScreen } from "@/screens/settings-screen";
import { VerifyEmailScreen } from "@/screens/verify-email-screen";
import { MyContentScreen } from "@/screens/my-content-screen";
import { DraftsScreen } from "@/screens/drafts-screen";
import { MyCirclesScreen } from "@/screens/my-circles-screen";
import { CreateCircleScreen } from "@/screens/create-circle-screen";
import { NotificationSettingsScreen } from "@/screens/notification-settings-screen";
import { AccountSecurityScreen } from "@/screens/account-security-screen";
import { DataExportScreen } from "@/screens/data-export-screen";
import { SafetyScreen } from "@/screens/safety-screen";
import { HelpFeedbackScreen } from "@/screens/help-feedback-screen";
import { NetworkScreen } from "@/screens/network-screen";
import { ActivitiesScreen } from "@/screens/activities-screen";
import { ActivityDetailScreen } from "@/screens/activity-detail-screen";
import type { RootStackParamList } from "./types";

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Deep link configuration.
 *
 * Mirrors the web product's URL shapes (example.invalid/posts/:id, /circles/:slug,
 * /profiles/:id) so a link shared from the browser opens the matching native
 * screen when the app is installed.
 */
const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [Linking.createURL("/"), "campus-example://", getApiBaseUrl()],
  getStateFromPath(path, config) {
    return resolveNativeLinkState(path) ?? getStateFromPath(path, config);
  },
  config: {
    screens: {
      Tabs: {
        screens: {
          Home: "",
          Circles: "circles",
          Messages: "messages",
          Me: "me",
        },
      },
      PostDetail: "posts/:postId",
      WorkflowDetail: "workflows/:workflowId",
      CircleDetail: "circles/:slug",
      FeatureCircle: "feature/:featureType",
      FeatureCircleDetail: "feature/:featureType/:postId",
      Profile: "profiles/:userId",
      Conversation: "conversations/:conversationId",
      Settings: "settings",
      Safety: "settings/safety",
      Tasks: "me/tasks",
      Badges: "me/badges",
      GrowthRecords: "me/growth",
      Verification: "settings/verification",
      Compose: "compose",
    },
  },
};

// Survives the FontScaleBoundary remount (see components/font-scale-boundary.tsx)
// so a system text-size change does not reset the user's navigation stack.
let restoredNavigationState: InitialState | undefined;

export function RootNavigator() {
  const { loading, session } = useAuth();
  const { isDark, colors } = useTheme();

  useEffect(() => {
    // Keep the splash up only while the very first auth probe runs.
    if (!loading) void SplashScreen.hideAsync();
  }, [loading]);

  // Reflect the active palette in React Navigation's own chrome (background of
  // native transitions, modal scrim). We keep it close to our tokens rather
  // than RN's stock dark theme.
  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme : DefaultTheme).colors,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      primary: colors.brand,
      notification: colors.danger,
    },
  };

  if (loading) return null;

  return (
    <NavigationContainer
      linking={linking}
      theme={navTheme}
      initialState={session ? restoredNavigationState : undefined}
      onStateChange={(state) => {
        restoredNavigationState = state as InitialState | undefined;
      }}
    >
      {/* Push token registration + tap routing (no UI of its own). */}
      <PushBridge />
      <Stack.Navigator
        screenOptions={{
          headerTintColor: colors.text,
          headerStyle: { backgroundColor: colors.surface },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        {session ? (
          <>
            <Stack.Screen name="Tabs" component={TabNavigator} options={{ headerShown: false }} />
            <Stack.Screen
              name="PostDetail"
              component={PostDetailScreen}
              options={{ title: "帖子详情" }}
            />
            <Stack.Screen name="WorkflowDetail" component={WorkflowDetailScreen} options={{ title: "协作详情" }} />
            <Stack.Screen
              name="Compose"
              component={ComposeScreen}
              options={{
                headerShown: false,
                presentation: "transparentModal",
                animation: "slide_from_bottom",
                contentStyle: { backgroundColor: "transparent" },
              }}
            />
            <Stack.Screen
              name="CircleDetail"
              component={CircleDetailScreen}
              options={{ title: "圈子" }}
            />
            <Stack.Screen
              name="FeatureCircle"
              component={FeatureCircleScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="FeatureCircleDetail"
              component={FeatureCircleDetailScreen}
              options={{ headerShown: false }}
            />

            <Stack.Screen
              name="Profile"
              component={ProfileScreen}
              options={{ title: "个人主页" }}
            />
            <Stack.Screen
              name="Conversation"
              component={ConversationScreen}
              options={{ title: "私信" }}
            />
            <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "设置" }} />
<Stack.Screen name="NewMessage" component={NewMessageScreen} options={{ title: "发起私信" }} />
<Stack.Screen name="Feedback" component={FeedbackScreen} options={{ title: "意见反馈" }} />
            <Stack.Screen name="Search" component={SearchScreen} options={{ title: "搜索" }} />
            <Stack.Screen
              name="Collections"
              component={CollectionsScreen}
              options={{ title: "我的内容" }}
            />
            <Stack.Screen
              name="EditProfile"
              component={EditProfileScreen}
              options={{ title: "编辑资料" }}
            />
            <Stack.Screen
              name="Report"
              component={ReportScreen}
              options={{ title: "举报", presentation: "modal" }}
            />
            <Stack.Screen
              name="VerifyEmail"
              component={VerifyEmailScreen}
              options={{ title: "验证邮箱" }}
            />
            <Stack.Screen
              name="Relationships"
              component={RelationshipsScreen}
              options={({ route }) => ({
                title: route.params.type === "followers" ? "粉丝" : "关注",
              })}
            />
            <Stack.Screen name="Badges" component={BadgesScreen} options={{ title: "徽章与成长" }} />
            <Stack.Screen name="GrowthRecords" component={GrowthRecordsScreen} options={{ title: "成长记录" }} />
            <Stack.Screen name="BadgeDetail" component={BadgeDetailScreen} options={{ title: "徽章详情" }} />
            <Stack.Screen name="Tasks" component={TasksScreen} options={{ title: "任务中心" }} />
            <Stack.Screen
              name="CreatorAnalytics"
              component={CreatorAnalyticsScreen}
              options={{ title: "创作者数据" }}
            />
            <Stack.Screen
              name="Verification"
              component={VerificationScreen}
              options={{ title: "校园身份认证" }}
            />
            <Stack.Screen
              name="CampusVerificationHelp"
              component={CampusVerificationHelpScreen}
              options={{ title: "认证帮助" }}
            />
            <Stack.Screen
              name="PrivacySettings"
              component={PrivacySettingsScreen}
              options={{ title: "隐私设置" }}
            />
            <Stack.Screen
              name="BlockList"
              component={BlockListScreen}
              options={{ title: "黑名单管理" }}
            />
            <Stack.Screen
              name="MyContent"
              component={MyContentScreen}
              options={{ title: "内容管理" }}
            />
            <Stack.Screen name="Drafts" component={DraftsScreen} options={{ title: "草稿箱" }} />
            <Stack.Screen
              name="MyCircles"
              component={MyCirclesScreen}
              options={{ title: "管理我的圈子" }}
            />
            <Stack.Screen
              name="CreateCircle"
              component={CreateCircleScreen}
              options={{ title: "创建圈子" }}
            />
            <Stack.Screen
              name="NotificationSettings"
              component={NotificationSettingsScreen}
              options={{ title: "通知设置" }}
            />
            <Stack.Screen
              name="AccountSecurity"
              component={AccountSecurityScreen}
              options={{ title: "账号安全" }}
            />
            <Stack.Screen
              name="DataExport"
              component={DataExportScreen}
              options={{ title: "数据导出" }}
            />
            <Stack.Screen
              name="HelpFeedback"
              component={HelpFeedbackScreen}
              options={{ title: "帮助与反馈" }}
            />
            <Stack.Screen name="Safety" component={SafetyScreen} options={{ title: "安全与反馈" }} />
            <Stack.Screen
              name="Network"
              component={NetworkScreen}
              options={{ title: "同学校络" }}
            />
            <Stack.Screen
              name="Activities"
              component={ActivitiesScreen}
              options={{ title: "线下活动" }}
            />
            <Stack.Screen
              name="ActivityDetail"
              component={ActivityDetailScreen}
              options={{ title: "活动详情" }}
            />
            <Stack.Screen
              name="ImageViewer"
              component={ImageViewerScreen}
              options={{ headerShown: false, presentation: "fullScreenModal" }}
            />
          </>
        ) : (
          <>
            <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
            <Stack.Screen name="Register" component={RegisterScreen} options={{ title: "注册" }} />
            <Stack.Screen
              name="ForgotPassword"
              component={ForgotPasswordScreen}
              options={{ title: "找回密码" }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
