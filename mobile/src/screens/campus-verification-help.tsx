import Constants from "expo-constants";
import { AppIcon } from "@/components/AppIcon";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";

import { getApiBaseUrl } from "@/api/client";
import type { RootStackParamList } from "@/navigation/types";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";

/**
 * 如何获取学信网在线验证码帮助屏。
 *
 * 1:1 对齐 Web components/student-verification-help.tsx：
 *  - 7 步教程（认准 chsi.com.cn → 学信档案 → 在线验证报告 → 进入学信档案 →
 *    查看学籍报告 → 确认有效期复制 16 位码 → 返回提交）；
 *  - 教程图复用 Web public/help/student-verification/step-0X.webp；
 *  - 学信网官方外链 + #privacy 6 条隐私说明。
 */

type Step = {
  title: string;
  detail: string;
  image?: string;
  /** 原始宽高比，用于在手机上保留截图比例。 */
  ratio?: number;
};

function helpImage(file: string): string {
  return `${getApiBaseUrl()}/help/student-verification/${file}`;
}

const STEPS: Step[] = [
  {
    title: "找到学信网官方入口",
    detail:
      "可以在微信或浏览器搜索“学信网”，认准学信网官方服务与 chsi.com.cn 域名。不要把账号密码交给任何人。",
    image: helpImage("step-01.webp"),
    ratio: 1200 / 840,
  },
  {
    title: "进入学信档案",
    detail: "打开学信网服务菜单，选择“学信档案”，随后按学信网提示由本人登录。",
    image: helpImage("step-02.webp"),
    ratio: 1200 / 2521,
  },
  {
    title: "打开在线验证报告",
    detail: "进入学信档案后，在首页功能区选择“在线验证报告”。",
    image: helpImage("step-03.webp"),
    ratio: 1200 / 2555,
  },
  {
    title: "进入你的学信档案",
    detail: "如果页面先显示介绍页，点击“进入学信档案”继续。",
    image: helpImage("step-04.webp"),
    ratio: 1200 / 2559,
  },
  {
    title: "查看教育部学籍在线验证报告",
    detail:
      "在在线验证报告列表中找到《教育部学籍在线验证报告》，点击对应的“查看”。不要选择学历或学位报告。",
    image: helpImage("step-05.webp"),
    ratio: 1200 / 1150,
  },
  {
    title: "确认有效期并复制 16 位在线验证码",
    detail:
      "先确认报告状态为“有效”；如已失效，请在学信网延长验证有效期。打开报告后复制其中的 16 位在线验证码。",
    image: helpImage("step-06.webp"),
    ratio: 653 / 372,
  },
  {
    title: "返回校园同学圈完成认证",
    detail:
      "把 16 位在线验证码粘贴到在校生认证页并提交。平台只使用该验证码进行人工核验，不需要报告文件。",
  },
];

const PRIVACY: { lead: string; body: string }[] = [
  {
    lead: "为什么认证：",
    body: "帮助同学区分“已验证登录邮箱”和“已核验在校身份”，降低冒充学生带来的风险；认证不代表平台为交易或线下见面担保。",
  },
  {
    lead: "需要提供：",
    body: "一枚仍在有效期内的 16 位在线验证码。审核员会在学信网官方页面核对学校与当前在校状态。",
  },
  {
    lead: "谁能看到：",
    body: "只有具备身份审核权限的工作人员可显式查看临时验证码；每次查看都会记录审计。其他用户只能看到认证结果和认证类型。",
  },
  {
    lead: "保存多久：",
    body: "验证码使用应用层加密临时保存；审核通过、拒绝或要求重新提交后立即清理，未处理凭证最长保留 14 天。平台继续保留申请结果、处理时间、理由和必要审计记录。",
  },
  {
    lead: "如何删除：",
    body: "你可以在“数据请求说明”中申请访问或删除相关个人信息；账号注销流程也会处理与账号关联的数据，依法或为安全审计必须保留的最小记录除外。",
  },
  {
    lead: "标识有何不同：",
    body: "邮箱验证只证明邮箱可用；校园认证证明经核验的身份属性；成长徽章记录社区行为；圈主等角色只表示特定圈子的管理权限；会员标识仅代表当前会员方案，五者互不替代。",
  },
];

const CHSI_OFFICIAL_URL = Constants.expoConfig?.extra?.verificationHelpUrl as string | undefined;

export function CampusVerificationHelpScreen() {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const styles = useStyles();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, "CampusVerificationHelp">>();
  const scrollRef = useRef<ScrollView>(null);
  const privacyY = useRef(0);
  const [ready, setReady] = useState(false);

  // 从主屏“认证与隐私说明”进入时，定位到 #privacy 区。
  useEffect(() => {
    if (!ready) return;
    if (route.params?.scrollToPrivacy) {
      const t = setTimeout(() => {
        scrollRef.current?.scrollTo({ y: privacyY.current, animated: true });
      }, 250);
      return () => clearTimeout(t);
    }
  }, [ready, route.params?.scrollToPrivacy]);

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.container}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxl }}
      onContentSizeChange={() => setReady(true)}
    >
      {/* 认准 chsi.com.cn 提示条 */}
      <View style={[styles.banner, { backgroundColor: colors.brandSoft, borderColor: colors.brand }]}>
        <AppIcon name="shield-checkmark" size={22} color={colors.brand} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.bannerTitle, { color: colors.text }]}>认准 chsi.com.cn</Text>
          <Text style={[styles.bannerBody, { color: colors.textSecondary }]}>
            校园同学圈不会要求你提供学信网账号、密码、身份证、学号、报告 PDF、二维码或自拍。
          </Text>
        </View>
      </View>

      {/* 7 步教程 */}
      <View style={{ gap: spacing.md, marginTop: spacing.md }}>
        {STEPS.map((step, index) => (
          <View
            key={step.title}
            style={[styles.stepCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <View style={styles.stepHead}>
              <View style={[styles.stepBadge, { backgroundColor: colors.brand }]}>
                <Text style={[styles.stepBadgeText, { color: colors.textInverse }]}>{index + 1}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.stepTitle, { color: colors.text }]}>{step.title}</Text>
                <Text style={[styles.stepDesc, { color: colors.textSecondary }]}>{step.detail}</Text>
              </View>
            </View>
            {step.image ? (
              <View style={[styles.stepImageWrap, { backgroundColor: "#fff", borderTopColor: colors.border }]}>
                <Image
                  source={{ uri: step.image }}
                  style={{ width: "100%", aspectRatio: step.ratio }}
                  contentFit="contain"
                  transition={0}
                />
              </View>
            ) : null}
          </View>
        ))}
      </View>

      {/* 学信网官方外链 */}
      {CHSI_OFFICIAL_URL ? (<Pressable
        onPress={() => void Linking.openURL(CHSI_OFFICIAL_URL)}
        style={({ pressed }) => [
          styles.officialButton,
          { borderColor: colors.border, backgroundColor: colors.surface },
          pressed && { opacity: 0.85 },
        ]}
      >
        <AppIcon name="open-outline" size={16} color={colors.brand} />
        <Text style={[styles.officialButtonText, { color: colors.brand }]}>打开校验帮助</Text>
      </Pressable>) : null}

      {/* #privacy 认证与隐私说明 */}
      <View
        onLayout={(e) => {
          privacyY.current = e.nativeEvent.layout.y;
        }}
        style={[styles.privacyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <View style={styles.privacyHead}>
          <AppIcon name="lock-closed" size={18} color={colors.brand} />
          <Text style={[styles.privacyTitle, { color: colors.text }]}>认证与隐私说明</Text>
        </View>
        <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
          {PRIVACY.map((item) => (
            <Text key={item.lead} style={[styles.privacyLine, { color: colors.textSecondary }]}>
              <Text style={{ color: colors.text, fontWeight: "700" }}>{item.lead}</Text>
              {item.body}
            </Text>
          ))}
        </View>
        <Pressable
          onPress={() => navigation.navigate("DataExport")}
          style={{ alignSelf: "flex-start", paddingVertical: spacing.xs }}
        >
          <Text style={[styles.dataLink, { color: colors.brand }]}>查看数据请求说明</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    banner: {
      flexDirection: "row",
      gap: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      padding: spacing.md,
    },
    bannerTitle: { fontSize: fontSize.footnote, fontWeight: "700" },
    bannerBody: { fontSize: fontSize.caption, lineHeight: lineHeight.body, marginTop: 2 },
    stepCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      overflow: "hidden",
    },
    stepHead: { flexDirection: "row", gap: spacing.md, padding: spacing.md },
    stepBadge: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    stepBadgeText: { fontSize: fontSize.footnote, fontWeight: "800" },
    stepTitle: { fontSize: fontSize.footnote, fontWeight: "700" },
    stepDesc: { fontSize: fontSize.caption, lineHeight: lineHeight.body, marginTop: 2 },
    stepImageWrap: { borderTopWidth: StyleSheet.hairlineWidth, padding: spacing.xs },
    officialButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
      height: 44,
      borderRadius: radius.md,
      borderWidth: 1,
      marginTop: spacing.md,
    },
    officialButtonText: { fontSize: fontSize.footnote, fontWeight: "700" },
    privacyCard: {
      borderRadius: radius.lg,
      borderWidth: 1,
      padding: spacing.lg,
      marginTop: spacing.lg,
    },
    privacyHead: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
    privacyTitle: { fontSize: fontSize.body, fontWeight: "800" },
    privacyLine: { fontSize: fontSize.caption, lineHeight: lineHeight.body },
    dataLink: { fontSize: fontSize.footnote, fontWeight: "600" },
  });
}
