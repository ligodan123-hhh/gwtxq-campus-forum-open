export type MissionCadence = "one_time" | "weekly";
export type MissionStatus = "active" | "completed";

export type MissionDefinition = {
  code: string;
  title: string;
  description: string;
  cadence: MissionCadence;
  metricType: string;
  target: number;
  rewardKey: string | null;
};

export type MissionProgressViewModel = {
  code: string;
  title: string;
  description: string;
  cadence: MissionCadence;
  periodKey: string;
  progress: number;
  target: number;
  percent: number;
  status: MissionStatus;
  completedAt: string | null;
  reward: {
    key: string;
    label: string;
    granted: boolean;
  } | null;
};

export const MISSION_DEFINITIONS: MissionDefinition[] = [
  {
    code: "complete-profile",
    title: "完善同学名片",
    description: "补充简介、学院和年级，让其他同学更容易认识你。",
    cadence: "one_time",
    metricType: "profile_complete",
    target: 1,
    rewardKey: "growth-record-profile",
  },
  {
    code: "first-approved-post",
    title: "发布第一条内容",
    description: "在同学圈完成第一次发布。",
    cadence: "one_time",
    metricType: "first_post_created",
    target: 1,
    rewardKey: "growth-record-first-post",
  },
  {
    code: "weekly-circle-contribution",
    title: "本周参与圈子共建",
    description: "通过有效发帖、评论、回复或签到累计 5 点圈子贡献。",
    cadence: "weekly",
    metricType: "circle_contribution",
    target: 5,
    rewardKey: "growth-record-circle-week",
  },
  {
    code: "weekly-campus-collaboration",
    title: "本周完成一次校园协作",
    description: "与另一位同学完成一次双方确认的校园协作。",
    cadence: "weekly",
    metricType: "workflow_completed",
    target: 1,
    rewardKey: "growth-record-collaboration-week",
  },
];

export function rewardLabel(rewardKey: string) {
  if (rewardKey === "growth-record-profile") return "资料完善记录";
  if (rewardKey === "growth-record-first-post") return "首次发布记录";
  if (rewardKey === "growth-record-circle-week") return "本周圈子共建记录";
  if (rewardKey === "growth-record-collaboration-week")
    return "本周校园互助记录";
  return "成长记录";
}
