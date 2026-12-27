export type PrivateAddress = {
  countryOrRegion: string;
  province: string;
  city: string;
  district: string;
  streetOrCommunity: string;
  buildingOrDorm: string;
  roomOrDoor: string;
  note: string;
};

export const PROFILE_FIELD_KEYS = [
  "cover",
  "bio",
  "college",
  "year",
  "major",
  "studyStage",
  "gender",
  "age",
  "hometown",
  "currentRegion",
  "campusLocation",
  "mbti",
  "interests",
  "languages",
  "canHelp",
  "currentStatus",
  "socialGoal",
  "campusAddress",
  "douyin",
  "wechat",
  "qq",
] as const;

export type ProfileFieldKey = (typeof PROFILE_FIELD_KEYS)[number];
export type ProfileFieldVisibility = "public" | "followers" | "private";
export type ProfileVisibilityMap = Record<
  ProfileFieldKey,
  ProfileFieldVisibility
>;

export type ProfileDisplaySection = "campus" | "personal" | "contact";

export type ProfileSummaryItem = {
  key: "campus" | "currentRegion" | "hometown";
  value: string;
};

export type ProfileDisplayField = {
  key: string;
  section: ProfileDisplaySection;
  label: string;
  value: string;
  copyable?: boolean;
  hint?: string;
};

export const PROFILE_FIELD_LABELS: Record<ProfileFieldKey, string> = {
  cover: "主页封面",
  bio: "个人简介",
  college: "学院",
  year: "年级",
  major: "专业",
  studyStage: "学段",
  gender: "性别",
  age: "年龄",
  hometown: "家乡",
  currentRegion: "当前地区",
  campusLocation: "常用校区",
  mbti: "MBTI",
  interests: "兴趣",
  languages: "常用语言",
  canHelp: "我能提供的帮助",
  currentStatus: "当前状态",
  socialGoal: "交友目的",
  campusAddress: "校园地址",
  douyin: "抖音号",
  wechat: "微信号",
  qq: "QQ 号",
};

export const DEFAULT_PROFILE_FIELD_VISIBILITY: ProfileVisibilityMap = {
  cover: "public",
  bio: "public",
  college: "public",
  year: "public",
  major: "public",
  studyStage: "public",
  gender: "public",
  age: "private",
  hometown: "public",
  currentRegion: "private",
  campusLocation: "private",
  mbti: "public",
  interests: "public",
  languages: "private",
  canHelp: "public",
  currentStatus: "public",
  socialGoal: "private",
  campusAddress: "private",
  douyin: "private",
  wechat: "private",
  qq: "private",
};

export type CampusAddress = {
  campus: string;
  dormitoryOrBuilding: string;
  room: string;
  detail: string;
};

export type SocialAccounts = {
  douyin: string;
  wechat: string;
  qq: string;
};

export type PrivateProfilePayloadV2 = {
  version: 2;
  campusAddress: CampusAddress;
  socialAccounts: SocialAccounts;
  /** Kept only so existing development data can be read during migration. */
  legacyAddress: PrivateAddress;
};

export type PrivateProfileDetails = {
  address: PrivateAddress;
  campusAddress: CampusAddress;
  socialAccounts: SocialAccounts;
  updatedAt: string | null;
};

export const EMPTY_PRIVATE_ADDRESS: PrivateAddress = {
  countryOrRegion: "中国",
  province: "",
  city: "",
  district: "",
  streetOrCommunity: "",
  buildingOrDorm: "",
  roomOrDoor: "",
  note: "",
};

export const EMPTY_CAMPUS_ADDRESS: CampusAddress = {
  campus: "",
  dormitoryOrBuilding: "",
  room: "",
  detail: "",
};

export const EMPTY_SOCIAL_ACCOUNTS: SocialAccounts = {
  douyin: "",
  wechat: "",
  qq: "",
};

export const EMPTY_PRIVATE_PROFILE_PAYLOAD: PrivateProfilePayloadV2 = {
  version: 2,
  campusAddress: EMPTY_CAMPUS_ADDRESS,
  socialAccounts: EMPTY_SOCIAL_ACCOUNTS,
  legacyAddress: EMPTY_PRIVATE_ADDRESS,
};

export const CAMPUS_LOCATION_OPTIONS = [
  "白云山校区",
  "大学城校区",
  "其他/校外",
] as const;

const LEGACY_FIELD_KEYS: Partial<Record<ProfileFieldKey, string>> = {
  college: "showCollege",
  year: "showYear",
  major: "showMajor",
  gender: "showGender",
  age: "showAge",
  hometown: "showHometown",
  currentRegion: "showCurrentRegion",
  campusLocation: "showCampusLocation",
  mbti: "showMbti",
  interests: "showInterests",
  languages: "showLanguages",
  canHelp: "showCanHelp",
  currentStatus: "showStatus",
  socialGoal: "showSocialGoal",
};

export function normalizeProfileFieldVisibility(
  privacy?: Record<string, unknown> | null,
): ProfileVisibilityMap {
  const configured =
    privacy?.fieldVisibility && typeof privacy.fieldVisibility === "object"
      ? (privacy.fieldVisibility as Record<string, unknown>)
      : {};
  const normalized = { ...DEFAULT_PROFILE_FIELD_VISIBILITY };

  for (const key of PROFILE_FIELD_KEYS) {
    const next = configured[key];
    if (next === "public" || next === "followers" || next === "private") {
      normalized[key] = next;
      continue;
    }
    const legacyKey = LEGACY_FIELD_KEYS[key];
    if (!legacyKey || typeof privacy?.[legacyKey] !== "boolean") continue;
    normalized[key] = privacy[legacyKey] ? "public" : "private";
  }

  return normalized;
}

export function canViewProfileField(input: {
  visibility: ProfileFieldVisibility;
  owner: boolean;
  following: boolean;
}) {
  return (
    input.owner ||
    input.visibility === "public" ||
    (input.visibility === "followers" && input.following)
  );
}

export function createEmptyPrivateProfile(): PrivateProfileDetails {
  return {
    address: { ...EMPTY_PRIVATE_ADDRESS },
    campusAddress: { ...EMPTY_CAMPUS_ADDRESS },
    socialAccounts: { ...EMPTY_SOCIAL_ACCOUNTS },
    updatedAt: null,
  };
}
