import type { ContentViewModel, ReportTargetType } from "../api/types";
import type { SafetyTab } from "../api/safety-types";

/**
 * Route contracts.
 *
 * Typed separately from the navigator so screens and deep links share one
 * definition of what parameters each destination needs.
 */
export type RootStackParamList = {
  Login: undefined;
  Tabs: undefined;
  PostDetail: { postId: string; preview?: ContentViewModel };
  WorkflowDetail: { workflowId: string };
  Compose:
    | {
        circleId?: string;
        circleName?: string;
        initialKind?: string;
        draftId?: string;
        /** W2: open the composer in edit mode for an existing post. */
        editPostId?: string;
      }
    | undefined;
  CircleDetail: { slug: string; name?: string };
  /** W3 功能圈门面（闲置集市 / 搭子招募 / 互助任务 / 技能服务 / 失物招领 / 树洞）。 */
  FeatureCircle: { featureType: string };
  /** W3-B 功能圈结构化详情（互助状态流 / 技能预约 / 失物认领 / 树洞匿名评论）。 */
  FeatureCircleDetail: { postId: string; featureType: string; preview?: ContentViewModel };
  Profile: { userId: string; nickname?: string };
  Conversation: { conversationId: string; title?: string };
  NewMessage: undefined;
  Feedback: undefined;
  Settings: undefined;
  ImageViewer: { urls: string[]; index?: number };
  Search: undefined;
  Collections: { kind?: "saved" | "liked" };
  EditProfile: undefined;
  Report: { targetType: ReportTargetType; targetId: string; title?: string };
  Register: undefined;
  ForgotPassword: undefined;
  VerifyEmail: undefined;
  Relationships: { userId: string; type?: "followers" | "following"; nickname?: string };
  Badges: undefined;
  /** 成长记录：成长值事件明细（F14 双端对齐）。 */
  GrowthRecords: undefined;
  BadgeDetail: { badgeId: string };
  Tasks: undefined;
  CreatorAnalytics: undefined;
  Verification: undefined;
  /** 校园认证帮助屏：scrollToPrivacy 时定位到 #privacy 隐私说明区。 */
  CampusVerificationHelp: { scrollToPrivacy?: boolean } | undefined;
  PrivacySettings: undefined;
  BlockList: undefined;
  /* --- W9 我的二级页矩阵 --- */
  /** 内容管理：我发布的帖子列表（状态/互动/编辑/下架/数据）。 */
  MyContent: undefined;
  /** 草稿箱：本地草稿列表，点击回填到发布器。 */
  Drafts: undefined;
  /** 管理我的圈子：我创建 + 我加入。 */
  MyCircles: undefined;
  /** 创建圈子：资格校验 + 名称/简介/分类，成功后进圈子详情。 */
  CreateCircle: undefined;
  /** 通知设置：推送总开关 + 细粒度开关 + 免打扰（本地偏好）。 */
  NotificationSettings: undefined;
  /** 账号安全：改密/注销/数据导出均在 App 内完成。 */
  AccountSecurity: undefined;
  /** 数据导出：本人请求状态与认证 JSON 保存。 */
  DataExport: undefined;
  /** 与网页共用处罚、举报、申诉和复核结果。 */
  Safety: { tab?: SafetyTab };
  /** 帮助与反馈：FAQ + 反馈表单 + 关于。 */
  HelpFeedback: undefined;
  /** W11 同学校络：同学推荐（按院系/专业/年级），对齐 Web /network。 */
  Network: undefined;
  /** C4 线下活动：列表（报名中 / 我报名的 / 我发起的）。 */
  Activities: { filter?: "upcoming" | "mine" | "organized" } | undefined;
  /** C4 活动详情：报名、取消、发起人签到与发通知。 */
  ActivityDetail: { id: string; title?: string };
};

export type TabParamList = {
  Home: { presetFilter?: string } | undefined;
  Circles: undefined;
  Compose: undefined;
  Messages: undefined;
  Me: undefined;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
