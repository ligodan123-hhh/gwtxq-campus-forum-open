import type { ProfileVisibilityMap } from "@/lib/profile";

export type AuditStatus = "pending" | "approved" | "rejected" | "hidden";

const DEFAULT_USER_ID = "u-lin";
const CURRENT_USER_STORAGE_KEY = "gdufs-current-user-id";

function readCurrentUserId(): string {
  if (typeof window !== "undefined") {
    try {
      return localStorage.getItem(CURRENT_USER_STORAGE_KEY) || DEFAULT_USER_ID;
    } catch {
      return DEFAULT_USER_ID;
    }
  }
  return DEFAULT_USER_ID;
}

export function getCurrentUserId(): string {
  return readCurrentUserId();
}

export function setCurrentUserId(id: string) {
  CURRENT_USER_ID = id;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(CURRENT_USER_STORAGE_KEY, id);
    } catch {
      // ignore
    }
  }
}

/** @deprecated Prefer getCurrentUserId() in new code. Kept as a live binding for legacy V1-V3 modules. */
export let CURRENT_USER_ID = readCurrentUserId();
export const PROFILE_STORAGE_KEY = "gdufs-current-profile-v2";

// Login/Registration system
const USERS_STORAGE_KEY = "gdufs-users";

export type MockIdentityVerification = {
  id: string;
  type?: "student" | "alumni" | "staff" | "organization" | "institution" | "campus_service";
  organizationId?: string;
  method: "campus_email" | "manual_document" | "school_sso" | "chsi_manual";
  status:
    | "draft"
    | "pending"
    | "needs_changes"
    | "approved"
    | "rejected"
    | "revoked";
  campusEmail?: string;
  evidenceType?:
    | "student_card"
    | "academic_portal"
    | "course_schedule"
    | "alumni_record"
    | "staff_record"
    | "organization_authorization"
    | "institution_authorization"
    | "campus_service_qualification";
  submittedAt?: string;
  verifiedAt?: string;
  expiresAt?: string | null;
  reviewNote?: string;
};

export type MockUser = {
  id: string;
  handle: string;
  name: string;
  email?: string;
  password?: string;
  passwordHash?: string;
  passwordSalt?: string;
  emailVerified?: boolean;
  campusEmailVerified?: boolean;
  campusAccessStatus?:
    | "unverified"
    | "pending"
    | "needs_changes"
    | "approved"
    | "rejected"
    | "revoked";
  identityVerifications?: MockIdentityVerification[];
  verificationCode?: string;
  verificationExpiresAt?: string;
  resetCode?: string;
  resetExpiresAt?: string;
  profile: Profile;
};

export function getAllUsers(): MockUser[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is MockUser => Boolean(item && typeof item === "object"))
      .map(normalizeStoredUser);
  } catch {
    return [];
  }
}

export function saveUsers(users: MockUser[]) {
  if (typeof window !== "undefined") {
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
  }
}

export function registerUser(handle: string, password: string, name: string): MockUser | null {
  const users = getAllUsers();
  if (users.some(u => u.handle === handle)) return null;
  
  const id = `u-${Date.now()}`;
  const newUser: MockUser = {
    id,
    handle,
    name,
    email: `${handle}@demo.local`,
    password,
    emailVerified: true,
    campusEmailVerified: false,
    campusAccessStatus: "unverified",
    identityVerifications: [],
    profile: createDefaultProfile(id, name, handle),
  };
  users.push(newUser);
  saveUsers(users);
  setCurrentUserId(id);
  return newUser;
}

export function loginUser(handle: string, password: string): MockUser | null {
  const users = getAllUsers();
  const user = users.find(u => u.handle === handle && u.password === password);
  if (user) setCurrentUserId(user.id);
  return user || null;
}

export function logoutUser() {
  CURRENT_USER_ID = DEFAULT_USER_ID;
  if (typeof window !== "undefined") {
    localStorage.removeItem(CURRENT_USER_STORAGE_KEY);
  }
}

export function isLoggedIn(): boolean {
  if (typeof window === "undefined") return false;
  return !!localStorage.getItem(CURRENT_USER_STORAGE_KEY);
}

function createDefaultProfile(id: string, name: string, handle: string): Profile {
  return {
    id,
    name,
    nickname: name,
    handle: `@${handle}`,
    initials: name.charAt(0),
    avatar: name.charAt(0),
    cover: "广外校园",
    campus: "广外校园",
    college: "",
    year: "",
    bio: "",
    verified: false,
    level: "晨光 Lv.1",
    badges: [],
    tags: [],
    identityTags: [],
    contribution: 0,
    followingCount: 0,
    followerCount: 0,
    likesReceived: 0,
    joinedCircleSlugs: [],
    publicPostIds: [],
    buddyPostIds: [],
    marketItemIds: [],
    privacySettings: {
      showCircles: true,
      showPosts: true,
      showBadges: true,
      showLevel: true,
      showCampusVerified: true,
      dmPermission: "everyone",
      profileVisibility: "public",
      followPermission: "everyone",
      followingListVisibility: "public",
      followerListVisibility: "public",
    },
    auditStatus: "approved",
    stats: { posts: 0, circles: 0, likes: 0 },
  };
}

/**
 * Older demos and imported browser snapshots may contain only the top-level
 * account fields. Hydrate those records before any page reads nested profile
 * values so a stale localStorage payload cannot crash the publisher or inbox.
 */
function normalizeStoredUser(user: MockUser): MockUser {
  const rawProfile =
    user.profile && typeof user.profile === "object"
      ? (user.profile as Partial<Profile>)
      : {};
  const id = typeof user.id === "string" && user.id ? user.id : `u-${Date.now()}`;
  const handleSource =
    (typeof user.handle === "string" && user.handle) ||
    (typeof rawProfile.handle === "string" && rawProfile.handle) ||
    id;
  const handle = handleSource.replace(/^@/, "");
  const name =
    (typeof user.name === "string" && user.name) ||
    (typeof rawProfile.nickname === "string" && rawProfile.nickname) ||
    handle;
  const defaults = createDefaultProfile(id, name, handle);
  const rawPrivacy: Partial<PrivacySettings> =
    rawProfile.privacySettings && typeof rawProfile.privacySettings === "object"
      ? rawProfile.privacySettings
      : {};
  const rawStats =
    rawProfile.stats && typeof rawProfile.stats === "object"
      ? rawProfile.stats
      : {};

  return {
    ...user,
    id,
    handle,
    name,
    profile: {
      ...defaults,
      ...rawProfile,
      id,
      name:
        typeof rawProfile.name === "string" && rawProfile.name
          ? rawProfile.name
          : name,
      nickname:
        typeof rawProfile.nickname === "string" && rawProfile.nickname
          ? rawProfile.nickname
          : name,
      handle:
        typeof rawProfile.handle === "string" && rawProfile.handle
          ? `@${rawProfile.handle.replace(/^@/, "")}`
          : `@${handle}`,
      privacySettings: {
        ...defaults.privacySettings,
        ...rawPrivacy,
        followingListVisibility:
          rawPrivacy.followingListVisibility === "public" ||
          rawPrivacy.followingListVisibility === "followers" ||
          rawPrivacy.followingListVisibility === "private"
            ? rawPrivacy.followingListVisibility
            : rawPrivacy.showFollowingCount === false
              ? "private"
              : "public",
        followerListVisibility:
          rawPrivacy.followerListVisibility === "public" ||
          rawPrivacy.followerListVisibility === "followers" ||
          rawPrivacy.followerListVisibility === "private"
            ? rawPrivacy.followerListVisibility
            : rawPrivacy.showFollowerCount === false
              ? "private"
              : "public",
        fieldVisibility: {
          ...defaults.privacySettings.fieldVisibility,
          ...(rawPrivacy.fieldVisibility ?? {}),
        },
      },
      stats: {
        ...defaults.stats,
        ...rawStats,
      },
    },
  };
}

export function initializeDefaultUsers() {
  const users = getAllUsers();
  if (users.length === 0) {
    const approvedStudentIdentity = (userId: string): MockIdentityVerification[] => [{
      id: `mock-student-${userId}`,
      type: "student",
      method: "manual_document",
      status: "approved",
      submittedAt: "2026-07-01T08:00:00.000Z",
      verifiedAt: "2026-07-02T08:00:00.000Z",
      expiresAt: null,
    }];
    const defaultUsers: MockUser[] = [
      { id: "u-lin", handle: "morning-lin", name: "林同学", email: "morning-lin@campus.gdufs.mock", password: "123456", emailVerified: true, campusEmailVerified: true, campusAccessStatus: "approved", identityVerifications: approvedStudentIdentity("u-lin"), profile: profiles[0] },
      { id: "u-chen", handle: "canton-notes", name: "陈同学", email: "canton-notes@campus.gdufs.mock", password: "123456", emailVerified: true, campusEmailVerified: true, campusAccessStatus: "approved", identityVerifications: approvedStudentIdentity("u-chen"), profile: profiles[1] },
      { id: "u-wu", handle: "team-up-wu", name: "吴同学", email: "team-up-wu@campus.gdufs.mock", password: "123456", emailVerified: true, campusEmailVerified: true, campusAccessStatus: "approved", profile: profiles[2] },
      { id: "u-wang", handle: "design-wang", name: "王同学", email: "design-wang@campus.gdufs.mock", password: "123456", emailVerified: true, campusEmailVerified: true, campusAccessStatus: "approved", profile: profiles[3] },
      { id: "u-li", handle: "debate-li", name: "李同学", email: "debate-li@campus.gdufs.mock", password: "123456", emailVerified: true, campusEmailVerified: true, campusAccessStatus: "approved", profile: profiles[4] },
      { id: "u-pending", handle: "pending-campus", name: "待认证同学", email: "pending@example.com", password: "123456", emailVerified: true, campusEmailVerified: false, campusAccessStatus: "unverified", profile: createDefaultProfile("u-pending", "待认证同学", "pending-campus") },
    ];
    saveUsers(defaultUsers);
  } else {
    const normalizedUsers = users.map((user) => ({
      ...user,
      email: user.email ?? `${user.handle}@demo.local`,
      emailVerified: user.emailVerified ?? true,
      campusEmailVerified: user.campusEmailVerified ?? false,
      campusAccessStatus:
        user.campusAccessStatus ?? "approved",
      identityVerifications: Array.isArray(user.identityVerifications)
        ? user.identityVerifications
        : [],
    }));
    if (!normalizedUsers.some((user) => user.id === "u-pending"))
      normalizedUsers.push({
        id: "u-pending",
        handle: "pending-campus",
        name: "待认证同学",
        email: "pending@example.com",
        password: "123456",
        emailVerified: true,
        campusEmailVerified: false,
        campusAccessStatus: "unverified",
        identityVerifications: [],
        profile: createDefaultProfile("u-pending", "待认证同学", "pending-campus"),
      });
    saveUsers(normalizedUsers);
  }
}

export type DmPermission = "everyone" | "following" | "sameCircle" | "none";
export type ProfileVisibility = "public" | "followers" | "private";
export type FollowPermission = "everyone" | "sameCircle" | "none";

export type PrivacySettings = {
  showCircles: boolean;
  showPosts: boolean;
  showBadges: boolean;
  showLevel: boolean;
  showCampusVerified: boolean;
  showCollections?: boolean;
  showLikes?: boolean;
  showCollege?: boolean;
  showYear?: boolean;
  showMajor?: boolean;
  showGender?: boolean;
  showAge?: boolean;
  showHometown?: boolean;
  showCurrentRegion?: boolean;
  showCampusLocation?: boolean;
  showMbti?: boolean;
  showInterests?: boolean;
  showLanguages?: boolean;
  showSocialGoal?: boolean;
  showStatus?: boolean;
  showCanHelp?: boolean;
  showFollowingCount?: boolean;
  showFollowerCount?: boolean;
  followingListVisibility?: ProfileVisibility;
  followerListVisibility?: ProfileVisibility;
  fieldVisibility?: Partial<ProfileVisibilityMap>;
  dmPermission: DmPermission;
  profileVisibility: ProfileVisibility;
  followPermission: FollowPermission;
};

export const auditStatusMeta: Record<
  AuditStatus,
  { label: string; tone: "default" | "secondary" | "outline" | "destructive" }
> = {
  pending: { label: "待审核", tone: "secondary" },
  approved: { label: "已通过", tone: "default" },
  rejected: { label: "未通过", tone: "destructive" },
  hidden: { label: "已隐藏", tone: "outline" },
};

export type Profile = {
  id: string;
  name: string;
  nickname: string;
  handle: string;
  initials: string;
  avatar: string;
  cover: string;
  campus: string;
  college: string;
  year: string;
  bio: string;
  verified: boolean;
  level: string;
  badges: string[];
  tags: string[];
  identityTags: string[];
  contribution: number;
  followingCount: number;
  followerCount: number;
  likesReceived: number;
  joinedCircleSlugs: string[];
  publicPostIds: string[];
  buddyPostIds: string[];
  marketItemIds: string[];
  privacySettings: PrivacySettings;
  auditStatus: AuditStatus;
  stats: {
    posts: number;
    circles: number;
    likes: number;
  };
  major?: string;
  studyStage?: "undergraduate" | "graduate" | "other" | "unspecified";
  role?: string;
  campusInterests?: string[];
  socialGoal?: string;
  canHelp?: string[];
  currentStatus?: string;
  gender?: string;
  age?: number;
  birthDate?: string;
  hometown?: string;
  currentRegion?: string;
  campusLocation?: string;
  mbti?: string;
  languages?: string[];
  hobbies?: string[];
  signature?: string;
  coverTheme?: string;
  avatarMediaId?: string;
  coverMediaId?: string;
  primaryBadgeId?: string;
};

export type CircleKind = "official" | "user";
export type CircleAccess = "default" | "public" | "approval";
export type CircleFeatureType = "market" | "errand" | "skills" | "buddy" | "lost" | "treehole";
export type CircleCategory =
  | "学习"
  | "语言"
  | "搭子"
  | "游戏"
  | "二手"
  | "生活"
  | "失物"
  | "树洞"
  | "动漫"
  | "cos"
  | "技能"
  | "跑腿";

export type Circle = {
  slug: string;
  name: string;
  shortName: string;
  description: string;
  category: CircleCategory;
  type?: CircleKind;
  access?: CircleAccess;
  featureType?: CircleFeatureType;
  campus: string;
  members: number;
  heat: string;
  activeToday: number;
  ownerName: string;
  ownerId?: string;
  isOfficial?: boolean;
  muted?: boolean;
  hidden?: boolean;
  visibility?: "public" | "private";
  lifecycleStatus?: "active" | "archived";
  archivedAt?: string;
  archiveReason?: string;
  password?: string;
  adminIds?: string[];
  memberIds?: string[];
  joinRequests?: string[];
  mutedMemberIds?: string[];
  pinnedPostIds?: string[];
  checkInCount?: number;
  customNotice?: string;
  rules?: string;
  announcement?: string;
  verified: boolean;
  createdAt: string;
  coverNote: string;
  tags: string[];
  accent: "teal" | "blue" | "gold" | "coral" | "mint";
  auditStatus: AuditStatus;
  avatarMediaId?: string | null;
  avatarUrl?: string | null;
};

export type FeedPost = {
  id: string;
  detailId: string;
  title: string;
  excerpt: string;
  type: "日常" | "问答" | "活动" | "经验" | "失物" | "资料" | "组队";
  circleSlug: string;
  circleName: string;
  authorId: string;
  authorName: string;
  campus: string;
  createdAt: string;
  tags: string[];
  auditStatus: AuditStatus;
  visualTone: Circle["accent"];
  stats: {
    likes: number;
    comments: number;
    saves: number;
  };
};

export type MediaType = "text" | "image" | "video";

export type PostComment = {
  id: string;
  authorId: string;
  authorName: string;
  authorInitials: string;
  createdAt: string;
  text: string;
  parentId?: string;
  replyToUserId?: string;
  replyToName?: string;
  mediaAssetIds?: string[];
  hasExplicitTitle?: boolean;
  presentation?: "text" | "media" | "feature";
  limitedAuthor?: boolean;
};

export type PostDetail = {
  id: string;
  kind: HomeFeedItem["kind"];
  title: string;
  excerpt: string;
  content: string;
  author: {
    id: string;
    name: string;
    initials: string;
    campus: string;
    verifiedLabel: string;
  };
  source: string;
  circleName?: string;
  circleSlug?: string;
  tags: string[];
  likes: number;
  commentsCount: number;
  saves: number;
  mediaType: MediaType;
  mediaPlaceholder: string;
  mediaAssetIds?: string[];
  createdAt: string;
  visualTone: Circle["accent"];
  comments: PostComment[];
  publishing?: {
    contentDisclosure: "original" | "repost" | "ai_assisted" | "ai_generated";
    sourceNote?: string;
  };
};

export type BuddyPost = {
  id: string;
  title: string;
  category: "学习" | "饭搭子" | "运动" | "活动" | "出行" | "游戏" | "其他";
  time: string;
  location: string;
  lookingFor: string;
  authorId: string;
  authorName: string;
  auditStatus: AuditStatus;
  tags: string[];
};

export type MarketItem = {
  id: string;
  detailId?: string;
  title: string;
  price: string;
  condition: string;
  category?: "教材资料" | "数码" | "宿舍" | "生活" | "其他";
  campus: string;
  pickupSpot?: string;
  sellerId: string;
  sellerName: string;
  sellerInitials?: string;
  listedAt?: string;
  coverLabel?: string;
  coverTone?: Circle["accent"];
  stats?: {
    saves: number;
    comments: number;
  };
  auditStatus: AuditStatus;
  tags: string[];
  visualTone: Circle["accent"];
};

export type Conversation = {
  id: string;
  personId: string;
  name: string;
  initials: string;
  lastMessage: string;
  lastTime: string;
  unread: number;
  auditStatus: AuditStatus;
  messages: {
    id: string;
    from: "me" | "them";
    text: string;
    time: string;
    auditStatus: AuditStatus;
  }[];
};

export type HomeFeedItem = {
  id: string;
  detailId: string;
  detailHref: string;
  kind: "post" | "circle" | "buddy" | "market" | "game" | "treehole" | "topic";
  title: string;
  excerpt: string;
  source: string;
  authorId: string;
  authorName: string;
  authorInitials: string;
  campus: string;
  createdAt: string;
  tags: string[];
  auditStatus: AuditStatus;
  visualTone: Circle["accent"];
  meta: string;
  sourceSlug?: string;
  sourceType?: "hall" | "circle" | "feature";
  featureType?: CircleFeatureType;
  summaryMeta?: string;
  anonymous?: boolean;
  createdAtIso?: string;
  expiresAt?: string;
  status?: string;
  publicationState?: "draft" | "scheduled" | "published" | "stopped";
  scheduledAt?: string | null;
  publishedAt?: string | null;
  visibility?: "public" | "followers" | "private";
  commentPermission?: "everyone" | "contacts" | "off";
  contentDisclosure?: "original" | "repost" | "ai_assisted" | "ai_generated";
  sourceNote?: string;
  locationLabel?: string;
  coauthorIds?: string[];
  mediaType: MediaType;
  mediaPlaceholder: string;
  mediaAssetIds?: string[];
  /** Whether `title` came from the author rather than an internal route label. */
  hasExplicitTitle?: boolean;
  /** Shared presentation mode used by hall, circle and profile feeds. */
  presentation?: "text" | "media" | "feature";
  /** Marks content published while the author is still in restricted campus mode. */
  limitedAuthor?: boolean;
  /** Optional curated destination for a badge growth action. */
  badgeActionKey?: string;
  stats: {
    likes: number;
    comments: number;
    saves: number;
  };
};

export const profiles: Profile[] = [
  {
    id: "u-lin",
    name: "林同学",
    nickname: "林同学",
    handle: "@morning-lin",
    initials: "林",
    avatar: "林",
    cover: "晨光里的广外校园",
    campus: "广外校园",
    college: "英语语言文化学院",
    year: "2024 级",
    bio: "喜欢晨跑、语言学习和把期末复习表做得很好看。",
    verified: true,
    level: "晨光 Lv.4",
    badges: ["语伴达人", "复习规划师", "友好回复"],
    tags: ["语言学习", "图书馆", "晨跑", "轻社交"],
    identityTags: ["语言学习", "考研", "自习"],
    contribution: 2460,
    followingCount: 42,
    followerCount: 128,
    likesReceived: 246,
    joinedCircleSlugs: ["language-partners", "exam-library"],
    publicPostIds: ["p-001", "p-003"],
    buddyPostIds: ["b-002"],
    marketItemIds: ["m-002"],
    privacySettings: {
      showCircles: true,
      showPosts: true,
      showBadges: true,
      showLevel: true,
      showCampusVerified: true,
      showCollege: true,
      showYear: true,
      showMajor: true,
      showInterests: true,
      showStatus: true,
      showCanHelp: true,
      showFollowingCount: true,
      showFollowerCount: true,
      dmPermission: "everyone",
      profileVisibility: "public",
      followPermission: "everyone",
    },
    auditStatus: "approved",
    stats: { posts: 18, circles: 6, likes: 246 },
    major: "国际经济与贸易",
    role: "本科生",
    campusInterests: ["学习", "摄影", "二手"],
    socialGoal: "找饭搭子和自习搭子",
    canHelp: ["资料分享", "摄影"],
    currentStatus: "想找搭子",
    signature: "今天也要加油鸭",
    hometown: "广州",
    mbti: "ENFJ",
    hobbies: ["晨跑", "摄影", "语言学习"],
    coverTheme: "mint",
  },
  {
    id: "u-chen",
    name: "陈同学",
    nickname: "陈同学",
    handle: "@canton-notes",
    initials: "陈",
    avatar: "陈",
    cover: "图书馆三楼和二手书角",
    campus: "广外校园",
    college: "商学院",
    year: "2023 级",
    bio: "常驻图书馆三楼，偶尔出没二手书区。",
    verified: false,
    level: "晨光 Lv.5",
    badges: ["资料整理", "二手书友", "圈子活跃"],
    tags: ["资料整理", "二手资料", "课程交流"],
    identityTags: ["自习", "二手", "课程"],
    contribution: 3980,
    followingCount: 58,
    followerCount: 206,
    likesReceived: 398,
    joinedCircleSlugs: ["exam-library", "market", "buddy"],
    publicPostIds: ["p-002"],
    buddyPostIds: ["b-001"],
    marketItemIds: ["m-001"],
    privacySettings: {
      showCircles: true,
      showPosts: true,
      showBadges: true,
      showLevel: true,
      showCampusVerified: true,
      showCollege: true,
      showYear: true,
      showMajor: true,
      showInterests: true,
      showStatus: true,
      showCanHelp: true,
      dmPermission: "sameCircle",
      profileVisibility: "public",
      followPermission: "everyone",
    },
    auditStatus: "approved",
    stats: { posts: 27, circles: 9, likes: 398 },
    major: "会计学",
    role: "本科生",
    campusInterests: ["学习", "考研", "二手"],
    socialGoal: "找考研搭子",
    canHelp: ["资料分享", "简历修改"],
    currentStatus: "备考中",
    signature: "图书馆三楼常驻选手",
    hometown: "深圳",
    mbti: "ISTJ",
    hobbies: ["阅读", "整理资料", "咖啡"],
    coverTheme: "sky",
  },
  {
    id: "u-wu",
    name: "吴同学",
    nickname: "吴同学",
    handle: "@team-up-wu",
    initials: "吴",
    avatar: "吴",
    cover: "操场、饭堂和周末开黑",
    campus: "广外校园",
    college: "新闻与传播学院",
    year: "2022 级",
    bio: "拍广外校园、组队开黑、找好吃的。",
    verified: false,
    level: "晨光 Lv.3",
    badges: ["开黑队长", "校园随拍", "饭堂雷达"],
    tags: ["游戏开黑", "校园随拍", "饭搭子"],
    identityTags: ["游戏", "社团", "运动"],
    contribution: 1020,
    followingCount: 35,
    followerCount: 86,
    likesReceived: 102,
    joinedCircleSlugs: ["game-lobby", "buddy"],
    publicPostIds: ["p-004", "p-005"],
    buddyPostIds: ["b-003"],
    marketItemIds: ["m-003"],
    privacySettings: {
      showCircles: true,
      showPosts: true,
      showBadges: true,
      showLevel: false,
      showCampusVerified: true,
      showCollege: true,
      showYear: true,
      showInterests: true,
      showStatus: true,
      dmPermission: "following",
      profileVisibility: "public",
      followPermission: "sameCircle",
    },
    auditStatus: "pending",
    stats: { posts: 9, circles: 4, likes: 102 },
    major: "网络与新媒体",
    role: "本科生",
    campusInterests: ["游戏", "社团", "运动", "摄影"],
    socialGoal: "找游戏搭子和运动搭子",
    canHelp: ["摄影", "视频剪辑"],
    currentStatus: "轻社交",
    signature: "拍遍广外每个角落",
    hometown: "佛山",
    mbti: "ESFP",
    hobbies: ["游戏", "摄影", "篮球", "美食"],
    coverTheme: "sunset",
  },
  {
    id: "u-wang",
    name: "王同学",
    nickname: "王同学",
    handle: "@design-wang",
    initials: "王",
    avatar: "王",
    cover: "画板、色卡和深夜改稿",
    campus: "广外校园",
    college: "艺术学院",
    year: "2024 级",
    bio: "做设计、改PPT、拍校园，偶尔画手绘。",
    verified: false,
    level: "晨光 Lv.2",
    badges: ["PPT达人", "设计新手"],
    tags: ["设计", "PPT", "摄影", "手绘"],
    identityTags: ["设计", "艺术", "创意"],
    contribution: 580,
    followingCount: 28,
    followerCount: 45,
    likesReceived: 67,
    joinedCircleSlugs: ["exam-library"],
    publicPostIds: [],
    buddyPostIds: [],
    marketItemIds: [],
    privacySettings: {
      showCircles: true,
      showPosts: true,
      showBadges: true,
      showLevel: true,
      showCampusVerified: true,
      showCollege: true,
      showYear: true,
      showInterests: true,
      showStatus: true,
      dmPermission: "everyone",
      profileVisibility: "public",
      followPermission: "everyone",
    },
    auditStatus: "approved",
    stats: { posts: 5, circles: 2, likes: 67 },
    major: "视觉传达设计",
    role: "本科生",
    campusInterests: ["设计", "摄影", "手绘"],
    socialGoal: "找设计搭子和摄影搭子",
    canHelp: ["PPT设计", "海报制作", "摄影约拍"],
    currentStatus: "接单中",
    signature: "用设计记录校园美好",
    hometown: "珠海",
    mbti: "INFP",
    hobbies: ["设计", "摄影", "手绘", "看电影"],
    coverTheme: "sky",
  },
  {
    id: "u-li",
    name: "李同学",
    nickname: "李同学",
    handle: "@debate-li",
    initials: "李",
    avatar: "李",
    cover: "法条、案例和辩论赛",
    campus: "广外校园",
    college: "法学院",
    year: "2023 级",
    bio: "法学在读，辩论队成员，喜欢分析案例。",
    verified: true,
    level: "晨光 Lv.4",
    badges: ["辩论达人", "法学学霸", "热心解答"],
    tags: ["法学", "辩论", "案例分析", "考研"],
    identityTags: ["法学", "辩论", "学习"],
    contribution: 2100,
    followingCount: 42,
    followerCount: 95,
    likesReceived: 189,
    joinedCircleSlugs: ["exam-library", "language-partners"],
    publicPostIds: [],
    buddyPostIds: [],
    marketItemIds: [],
    privacySettings: {
      showCircles: true,
      showPosts: true,
      showBadges: true,
      showLevel: true,
      showCampusVerified: true,
      showCollege: true,
      showYear: true,
      showInterests: true,
      showStatus: true,
      dmPermission: "everyone",
      profileVisibility: "public",
      followPermission: "everyone",
    },
    auditStatus: "approved",
    stats: { posts: 15, circles: 5, likes: 189 },
    major: "法学",
    role: "本科生",
    campusInterests: ["法学", "辩论", "考研", "自习"],
    socialGoal: "找学习搭子和考研搭子",
    canHelp: ["法学辅导", "案例分析", "辩论技巧"],
    currentStatus: "备战考研",
    signature: "法条背不完，但还是要背",
    hometown: "广州",
    mbti: "ENTJ",
    hobbies: ["辩论", "阅读", "跑步", "法学研究"],
    coverTheme: "mint",
  },
];

const circleSeeds: Circle[] = [
  {
    slug: "market",
    name: "二手市场",
    shortName: "二手",
    description: "教材、资料、数码和宿舍闲置信息展示，不做支付担保。",
    category: "二手",
    type: "official",
    access: "default",
    featureType: "market",
    campus: "广外校园",
    members: 4280,
    heat: "开学季活跃",
    activeToday: 328,
    ownerName: "校园同学圈",
    ownerId: "system",
    isOfficial: true,
    visibility: "public",
    adminIds: [],
    memberIds: ["u-lin", "u-chen", "u-wu"],
    rules: "只做信息展示和联系入口，不提供支付担保，不介入线下交易。",
    announcement: "优先选择校内公共区域面交，不要提前转账。",
    customNotice: "二手市场只展示信息，不做平台担保和抽佣。",
    verified: true,
    createdAt: "2026-05-01",
    coverNote: "教材、资料、数码、生活用品",
    tags: ["二手", "教材", "资料", "闲置"],
    accent: "blue",
    auditStatus: "approved",
  },
  {
    slug: "errand",
    name: "校园跑腿",
    shortName: "跑腿",
    description: "送伞、带饭、拿快递、打印和资料递送的互助需求。",
    category: "跑腿",
    type: "official",
    access: "default",
    featureType: "errand",
    campus: "广外校园",
    members: 2160,
    heat: "雨天升温",
    activeToday: 142,
    ownerName: "校园同学圈",
    ownerId: "system",
    isOfficial: true,
    visibility: "public",
    adminIds: [],
    memberIds: ["u-lin", "u-chen"],
    rules: "跑腿只做互助信息撮合，小费只作为意向文本，不做交易闭环。",
    announcement: "请勿公开手机号、宿舍号、精确住址或身份证信息。",
    customNotice: "跑腿需求请优先约在公共区域交接。",
    verified: true,
    createdAt: "2026-05-02",
    coverNote: "带饭、拿快递、送资料",
    tags: ["跑腿", "互助", "快递", "打印"],
    accent: "mint",
    auditStatus: "approved",
  },
  {
    slug: "skills",
    name: "同校技能服务",
    shortName: "技能",
    description: "学习、语言、软件、游戏和情绪陪伴等技能展示入口。",
    category: "技能",
    type: "official",
    access: "default",
    featureType: "skills",
    campus: "广外校园",
    members: 1780,
    heat: "晚间咨询多",
    activeToday: 96,
    ownerName: "校园同学圈",
    ownerId: "system",
    isOfficial: true,
    visibility: "public",
    adminIds: [],
    memberIds: ["u-lin", "u-wu"],
    rules: "服务和参考价只作文本展示，不做担保、抽佣或平台交易。",
    announcement: "技能咨询建议先站内沟通，避免私下转账风险。",
    customNotice: "同校技能服务是前端 mock 信息展示，不代表平台认证服务质量。",
    verified: true,
    createdAt: "2026-05-03",
    coverNote: "语言、软件、学习和游戏技能",
    tags: ["技能", "语言", "软件", "咨询"],
    accent: "teal",
    auditStatus: "approved",
  },
  {
    slug: "buddy",
    name: "寻找搭子",
    shortName: "搭子",
    description: "自习、饭搭子、运动、周末活动和游戏组队。",
    category: "搭子",
    type: "official",
    access: "default",
    featureType: "buddy",
    campus: "广外校园",
    members: 3960,
    heat: "饭点活跃",
    activeToday: 255,
    ownerName: "校园同学圈",
    ownerId: "system",
    isOfficial: true,
    visibility: "public",
    adminIds: [],
    memberIds: ["u-lin", "u-chen", "u-wu"],
    rules: "搭子只做信息展示和联系入口，不公开敏感联系方式。",
    announcement: "请优先通过站内私信沟通，不要公开宿舍号和手机号。",
    customNotice: "找搭子请约公共区域，保护个人隐私。",
    verified: true,
    createdAt: "2026-05-04",
    coverNote: "学习、饭搭子、运动、游戏",
    tags: ["搭子", "自习", "饭搭子", "游戏"],
    accent: "coral",
    auditStatus: "approved",
  },
  {
    slug: "lost-found",
    name: "失物招领互助",
    shortName: "失物",
    description: "校园卡、雨伞、耳机、证件和其他失物线索互助。",
    category: "失物",
    type: "official",
    access: "default",
    featureType: "lost",
    campus: "广外校园",
    members: 2380,
    heat: "午后活跃",
    activeToday: 118,
    ownerName: "校园同学圈",
    ownerId: "system",
    isOfficial: true,
    visibility: "public",
    adminIds: [],
    memberIds: ["u-lin", "u-chen"],
    rules: "发布失物请打码，不公开完整姓名、学号和手机号。",
    announcement: "涉及证件和校园卡，请优先交到值班室或公共服务点。",
    customNotice: "失物信息请保护隐私，避免扩散完整个人信息。",
    verified: true,
    createdAt: "2026-05-05",
    coverNote: "失物、拾物和线索互助",
    tags: ["失物", "招领", "互助", "打码"],
    accent: "gold",
    auditStatus: "approved",
  },
  {
    slug: "treehole",
    name: "树洞与吐槽",
    shortName: "树洞",
    description: "匿名表达、情绪出口、提问和求建议，强审核展示。",
    category: "树洞",
    type: "official",
    access: "default",
    featureType: "treehole",
    campus: "广外校园",
    members: 3520,
    heat: "夜间活跃",
    activeToday: 204,
    ownerName: "校园同学圈",
    ownerId: "system",
    isOfficial: true,
    visibility: "public",
    adminIds: [],
    memberIds: ["u-lin", "u-wu"],
    rules: "树洞内容必须经过强审核，不展示人身攻击、隐私曝光或违法违规内容。",
    announcement: "可以匿名表达，但不要发布可识别个人身份的信息。",
    customNotice: "树洞与吐槽只做前端 mock，所有内容都预留人工审核。",
    verified: true,
    createdAt: "2026-05-06",
    coverNote: "匿名、情绪、求建议",
    tags: ["树洞", "吐槽", "匿名", "情绪"],
    accent: "mint",
    auditStatus: "approved",
  },
  {
    slug: "language-partners",
    name: "英语口语搭子圈",
    shortName: "语伴",
    description: "找语伴、练口语、分享语言学习方法。",
    category: "语言",
    type: "user",
    access: "public",
    campus: "广外校园",
    members: 2310,
    heat: "晚间活跃",
    activeToday: 156,
    ownerName: "林同学",
    ownerId: "u-lin",
    isOfficial: false,
    visibility: "public",
    adminIds: ["u-chen"],
    memberIds: ["u-lin", "u-chen", "u-wu"],
    customNotice: "每周三晚固定口语打卡，欢迎分享轻量练习方法。",
    rules: "请发布与语言学习、口语练习相关的内容。",
    announcement: "每周三晚固定口语打卡，欢迎新同学加入。",
    verified: true,
    createdAt: "2026-05-12",
    coverNote: "语伴、口语和小语种练习",
    tags: ["英语", "语言学习", "口语"],
    accent: "blue",
    auditStatus: "approved",
  },
  {
    slug: "exam-library",
    name: "图书馆自习圈",
    shortName: "自习",
    description: "课程资料、复习节奏、图书馆座位情报。",
    category: "学习",
    type: "user",
    access: "public",
    campus: "广外校园",
    members: 3580,
    heat: "考试周升温",
    activeToday: 286,
    ownerName: "陈同学",
    ownerId: "u-chen",
    isOfficial: false,
    visibility: "public",
    adminIds: ["u-lin"],
    memberIds: ["u-lin", "u-chen", "u-wu"],
    customNotice: "资料分享请注明来源，不发布侵权或敏感内容。",
    rules: "资料分享请注明来源，不发布侵权或敏感内容。",
    announcement: "考试周资料整理帖会优先置顶展示。",
    verified: true,
    createdAt: "2026-05-08",
    coverNote: "复习计划和课程资料目录",
    tags: ["图书馆", "复习", "课程"],
    accent: "gold",
    auditStatus: "approved",
  },
  {
    slug: "food-map",
    name: "饭搭子互助圈",
    shortName: "饭堂",
    description: "今天吃什么，以及哪一档不用排很久。",
    category: "搭子",
    type: "user",
    access: "public",
    campus: "广外校园",
    members: 1890,
    heat: "午饭前高峰",
    activeToday: 124,
    ownerName: "王同学",
    ownerId: "u-wang",
    isOfficial: false,
    visibility: "public",
    adminIds: [],
    memberIds: ["u-chen", "u-wu"],
    customNotice: "只约公共区域，避免公开手机号和宿舍号。",
    rules: "饭搭子信息只约公共区域，不公开手机号和宿舍号。",
    announcement: "午饭前后活跃，欢迎分享窗口排队情报。",
    verified: true,
    createdAt: "2026-05-20",
    coverNote: "今天吃什么的集体答案",
    tags: ["饭搭子", "饭堂", "生活"],
    accent: "coral",
    auditStatus: "approved",
  },
  {
    slug: "game-lobby",
    name: "王者荣耀开黑圈",
    shortName: "开黑",
    description: "组队、排位、休闲局，只展示组队信息。",
    category: "游戏",
    type: "user",
    access: "public",
    campus: "广外校园",
    members: 1540,
    heat: "周末活跃",
    activeToday: 92,
    ownerName: "吴同学",
    ownerId: "u-wu",
    isOfficial: false,
    visibility: "public",
    adminIds: [],
    memberIds: ["u-wang"],
    customNotice: "只做娱乐组队展示，禁止代练、账号交易和诱导转账。",
    rules: "禁止代练、账号交易、赌博、外挂和诱导私下转账。",
    announcement: "周末开黑帖较多，请标清时间和语音要求。",
    verified: false,
    createdAt: "2026-05-26",
    coverNote: "休闲组队，不做交易担保",
    tags: ["游戏开黑", "语音", "休闲"],
    accent: "mint",
    auditStatus: "pending",
  },
  {
    slug: "secondhand-market",
    name: "二手教材圈",
    shortName: "教材",
    description: "二手教材、课程资料和旧书交流，适合课程资料互助。",
    category: "二手",
    type: "user",
    access: "public",
    campus: "广外校园",
    members: 3020,
    heat: "开学季升温",
    activeToday: 188,
    ownerName: "同学圈编辑",
    ownerId: "system",
    isOfficial: false,
    visibility: "public",
    adminIds: [],
    memberIds: ["u-chen"],
    customNotice: "平台不担保交易，请优先公共区域面交并保留沟通记录。",
    rules: "只展示教材和资料信息，不提供支付担保。",
    announcement: "教材资料请注明课程、版本和成色。",
    verified: true,
    createdAt: "2026-05-15",
    coverNote: "二手书和课程资料展示",
    tags: ["二手资料", "教材", "面交"],
    accent: "blue",
    auditStatus: "approved",
  },
  {
    slug: "lost-found-help",
    name: "失物招领互助圈",
    shortName: "失物",
    description: "广外校园内的失物、拾物和线索互助。",
    category: "失物",
    type: "user",
    access: "public",
    campus: "广外校园",
    members: 1260,
    heat: "午后活跃",
    activeToday: 74,
    ownerName: "同学圈编辑",
    ownerId: "system",
    isOfficial: false,
    visibility: "public",
    adminIds: ["u-lin"],
    memberIds: ["u-lin", "u-chen"],
    customNotice: "失物信息请打码，不公开完整姓名、学号和手机号。",
    rules: "发布失物信息前请打码，不公开完整姓名、学号和手机号。",
    announcement: "拾到证件建议优先交到值班室或服务点。",
    verified: true,
    createdAt: "2026-05-29",
    coverNote: "丢了东西先别慌，线索在这里汇合",
    tags: ["失物招领", "互助", "校园"],
    accent: "mint",
    auditStatus: "approved",
  },
  {
    slug: "quiet-study-approval",
    name: "考研自习圈",
    shortName: "考研",
    description: "小范围打卡、资料互助和情绪支持的考研自习圈。",
    category: "学习",
    type: "user",
    access: "public",
    campus: "广外校园",
    members: 86,
    heat: "稳定打卡",
    activeToday: 18,
    ownerName: "李同学",
    ownerId: "u-li",
    isOfficial: false,
    visibility: "public",
    password: "",
    adminIds: [],
    memberIds: ["u-li", "u-chen"],
    joinRequests: [],
    customNotice: "考研自习圈只做 mock 展示，请勿发布真实敏感资料。",
    rules: "加入后请遵守圈规，圈内资料只做前端 mock。",
    announcement: "每天 22:30 前完成打卡即可。",
    verified: false,
    createdAt: "2026-05-30",
    coverNote: "小范围考研打卡，公开加入",
    tags: ["考研", "自习", "打卡"],
    accent: "teal",
    auditStatus: "approved",
  },
];

export const circles: Circle[] = circleSeeds
  .filter(
    (circle) =>
      !["food-map", "secondhand-market", "lost-found-help"].includes(
        circle.slug,
      ),
  )
  .map((circle) =>
    circle.slug === "language-partners"
      ? {
          ...circle,
          name: "英语口语练习圈",
          shortName: "口语练习",
          description: "围绕英语口语练习、主题讨论和长期打卡的学习圈。",
          tags: circle.tags.filter((tag) => !tag.includes("搭子")),
        }
      : circle,
  );

export const posts: FeedPost[] = [
  {
    id: "p-001",
    detailId: "3",
    title: "广外校园早八前的咖啡路线，哪家不用等太久？",
    excerpt: "从宿舍到教学楼一路试了三家，想整理一个早八补能地图，欢迎补充排队时间。",
    type: "日常",
    circleSlug: "hall",
    circleName: "校园同学圈",
    authorId: "u-lin",
    authorName: "林同学",
    campus: "广外校园",
    createdAt: "20 分钟前",
    tags: ["校园", "咖啡", "早八"],
    auditStatus: "approved",
    visualTone: "teal",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "p-002",
    detailId: "4",
    title: "英语演讲课找一个互改稿子的搭子",
    excerpt: "每周二晚上线上互改 30 分钟，主要看逻辑和表达，不需要暴露真实信息。",
    type: "问答",
    circleSlug: "language-partners",
    circleName: "英语口语练习圈",
    authorId: "u-chen",
    authorName: "陈同学",
    campus: "广外校园",
    createdAt: "1 小时前",
    tags: ["语伴", "演讲", "互改"],
    auditStatus: "approved",
    visualTone: "blue",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "p-003",
    detailId: "5",
    title: "期末复习计划表：把四门课拆到每天",
    excerpt: "做了一个清爽版复习节奏，适合还有两周但脑子有点乱的同学。",
    type: "资料",
    circleSlug: "exam-library",
    circleName: "图书馆自习圈",
    authorId: "u-lin",
    authorName: "林同学",
    campus: "广外校园",
    createdAt: "2 小时前",
    tags: ["图书馆", "计划", "资料"],
    auditStatus: "pending",
    visualTone: "gold",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "p-004",
    detailId: "6",
    title: "今晚有人一起去饭堂试新窗口吗？",
    excerpt: "预计 18:20 从图书馆出发，2 到 3 人就行，吃完各回各的。",
    type: "活动",
    circleSlug: "buddy",
    circleName: "寻找搭子",
    authorId: "u-wu",
    authorName: "吴同学",
    campus: "广外校园",
    createdAt: "3 小时前",
    tags: ["饭搭子", "饭堂", "晚饭"],
    auditStatus: "approved",
    visualTone: "coral",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "p-005",
    detailId: "7",
    title: "周五晚轻松局，缺两个能语音的队友",
    excerpt: "只打娱乐，不接交易、不代练，输赢随缘，最好 22:00 前结束。",
    type: "组队",
    circleSlug: "game-lobby",
    circleName: "王者荣耀开黑圈",
    authorId: "u-wu",
    authorName: "吴同学",
    campus: "广外校园",
    createdAt: "昨天",
    tags: ["游戏组队", "语音", "周五"],
    auditStatus: "approved",
    visualTone: "mint",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
];

export const homeFeed: HomeFeedItem[] = [
  {
    id: "hf-buddy-001",
    detailId: "8",
    detailHref: "/posts/8",
    kind: "buddy",
    title: "今晚图书馆自习搭子，不聊天版，主打互相监督。",
    excerpt: "19:00 到馆，结束前互相打个卡。",
    source: "图书馆自习圈",
    authorId: "u-chen",
    authorName: "陈同学",
    authorInitials: "陈",
    campus: "广外校园",
    createdAt: "刚刚",
    tags: ["学习搭子", "图书馆", "期末"],
    auditStatus: "approved",
    visualTone: "teal",
    meta: "搭子",
    mediaType: "image",
    mediaPlaceholder: "图书馆晨光座位",
    badgeActionKey: "thoughtful-reply",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "hf-food-001",
    detailId: "6",
    detailHref: "/posts/6",
    kind: "buddy",
    title: "二饭三楼那个牛肉面今天突然好吃，排队值了。",
    excerpt: "汤底比上周浓一点，赶课前也能吃完。",
    source: "寻找搭子",
    authorId: "u-wu",
    authorName: "吴同学",
    authorInitials: "吴",
    campus: "广外校园",
    createdAt: "18 分钟前",
    tags: ["食堂安利", "饭堂", "午饭"],
    auditStatus: "approved",
    visualTone: "coral",
    meta: "吃",
    mediaType: "image",
    mediaPlaceholder: "饭堂窗口随手拍",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "hf-lost-001",
    detailId: "10",
    detailHref: "/posts/10",
    kind: "topic",
    title: "捡到一张校园卡，在北门快递点附近。",
    excerpt: "已交到值班室，请失主带学生证来领。",
    source: "失物招领互助",
    authorId: "u-lin",
    authorName: "热心同学",
    authorInitials: "拾",
    campus: "广外校园",
    createdAt: "32 分钟前",
    tags: ["急寻失主", "校园卡", "北门"],
    auditStatus: "approved",
    visualTone: "blue",
    meta: "失物",
    mediaType: "image",
    mediaPlaceholder: "隐私打码保护",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "hf-market-001",
    detailId: "9",
    detailHref: "/posts/9",
    kind: "market",
    title: "出一本英语语言学概论，老师划重点的地方都还在。",
    excerpt: "广外校园可自提，只做信息展示。",
    source: "二手市场",
    authorId: "u-chen",
    authorName: "陈同学",
    authorInitials: "陈",
    campus: "广外校园",
    createdAt: "2 小时前",
    tags: ["二手书", "¥48", "可自提"],
    auditStatus: "approved",
    visualTone: "blue",
    meta: "¥48",
    mediaType: "image",
    mediaPlaceholder: "二手教材桌面图",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "hf-language-001",
    detailId: "4",
    detailHref: "/posts/4",
    kind: "post",
    title: "英语演讲课找互改稿子的搭子，30 分钟轻量版。",
    excerpt: "主要看逻辑和表达，不需要交换私人联系方式。",
    source: "英语口语练习圈",
    authorId: "u-chen",
    authorName: "陈同学",
    authorInitials: "陈",
    campus: "广外校园",
    createdAt: "1 小时前",
    tags: ["语言学习", "演讲", "互改"],
    auditStatus: "approved",
    visualTone: "blue",
    meta: "课程",
    mediaType: "image",
    mediaPlaceholder: "语言学习桌面",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "hf-game-001",
    detailId: "7",
    detailHref: "/posts/7",
    kind: "game",
    title: "周五晚轻松局，缺两个能语音的队友。",
    excerpt: "只打娱乐，不代练不交易，22:00 前结束。",
    source: "王者荣耀开黑圈",
    authorId: "u-wu",
    authorName: "吴同学",
    authorInitials: "吴",
    campus: "广外校园",
    createdAt: "昨天",
    tags: ["游戏开黑", "语音", "周五"],
    auditStatus: "approved",
    visualTone: "mint",
    meta: "开黑",
    mediaType: "video",
    mediaPlaceholder: "开黑组队封面",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "hf-treehole-001",
    detailId: "2",
    detailHref: "/posts/2",
    kind: "treehole",
    title: "树洞：考试周突然有点想家，大家会怎么缓过来？",
    excerpt: "不需要很正式的建议，只想听听真实的小办法。",
    source: "树洞与吐槽",
    sourceSlug: "treehole",
    sourceType: "feature",
    featureType: "treehole",
    authorId: "u-lin",
    authorName: "匿名同学",
    authorInitials: "匿",
    campus: "广外校园",
    createdAt: "12 分钟前",
    tags: ["树洞", "考试周", "情绪"],
    auditStatus: "approved",
    visualTone: "mint",
    meta: "匿名",
    summaryMeta: "匿名 · 情绪",
    anonymous: true,
    mediaType: "text",
    mediaPlaceholder: "树洞文字卡",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "hf-course-001",
    detailId: "5",
    detailHref: "/posts/5",
    kind: "post",
    title: "期末复习计划表：把四门课拆到每天。",
    excerpt: "适合还有两周但脑子有点乱的同学。",
    source: "图书馆自习圈",
    authorId: "u-lin",
    authorName: "林同学",
    authorInitials: "林",
    campus: "广外校园",
    createdAt: "2 小时前",
    tags: ["课程交流", "图书馆", "计划"],
    auditStatus: "pending",
    visualTone: "gold",
    meta: "课程",
    mediaType: "image",
    mediaPlaceholder: "复习计划便签",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "hf-coffee-001",
    detailId: "3",
    detailHref: "/posts/3",
    kind: "post",
    title: "早八前的咖啡路线，哪家不用等太久？",
    excerpt: "想整理一个广外校园早八补能地图。",
    source: "校园同学圈",
    authorId: "u-lin",
    authorName: "林同学",
    authorInitials: "林",
    campus: "广外校园",
    createdAt: "20 分钟前",
    tags: ["校园", "咖啡", "早八"],
    auditStatus: "approved",
    visualTone: "teal",
    meta: "日常",
    mediaType: "image",
    mediaPlaceholder: "早八咖啡路线",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
  {
    id: "hf-topic-001",
    detailId: "1",
    detailHref: "/posts/1",
    kind: "topic",
    title: "今日话题：你最常待的校园角落是哪里？",
    excerpt: "图书馆、饭堂靠窗位，还是教学楼旁边的小路？",
    source: "校园同学圈",
    authorId: "u-lin",
    authorName: "同学圈编辑",
    authorInitials: "圈",
    campus: "广外校园",
    createdAt: "置顶",
    tags: ["今日话题", "校园坐标", "轻讨论"],
    auditStatus: "approved",
    visualTone: "gold",
    meta: "话题",
    mediaType: "image",
    mediaPlaceholder: "校园角落征集",
    stats: { likes: 0, comments: 0, saves: 0 },
  },
];

export const postDetails: PostDetail[] = [
  {
    id: "1",
    kind: "topic",
    title: "今日话题：你最常待的校园角落是哪里？",
    excerpt: "广外校园里，每个人都有一个会反复路过、停留或发呆的小坐标。",
    content:
      "今天想收集一些带有校园感的小坐标：你最常待的是图书馆哪一层、饭堂哪个靠窗位，还是教学楼附近某条很安静的小路？\n\n不用写得很正式，也不用暴露精确位置。可以说一个模糊的方向、一个时间段，或者说说你为什么喜欢那里。后续这些回答可以整理成广外校园同学自己的轻量地图。",
    author: {
      id: "u-lin",
      name: "同学圈编辑",
      initials: "圈",
      campus: "广外校园",
      verifiedLabel: "广外同学认证",
    },
    source: "校园同学圈",
    tags: ["今日话题", "校园坐标", "轻讨论"],
    likes: 0,
    commentsCount: 2,
    saves: 0,
    mediaType: "image",
    mediaPlaceholder: "广外校园角落征集封面",
    createdAt: "置顶",
    visualTone: "gold",
    comments: [
      {
        id: "comment-1-1",
        authorId: "u-chen",
        authorName: "陈同学",
        authorInitials: "陈",
        createdAt: "8 分钟前",
        text: "图书馆靠窗的位置最稳，下午光线刚好，适合背单词。",
      },
      {
        id: "comment-1-2",
        authorId: "u-wu",
        authorName: "吴同学",
        authorInitials: "吴",
        createdAt: "刚刚",
        text: "饭堂外面那条路晚上很舒服，散步回来再写作业会冷静一点。",
      },
    ],
  },
  {
    id: "2",
    kind: "treehole",
    title: "树洞：考试周突然有点想家，大家会怎么缓过来？",
    excerpt: "不需要很正式的建议，只想听听同学们真实的小办法。",
    content:
      "考试周有时候不是不会复习，而是突然觉得人有点空。想听听大家会怎么把自己拉回来一点点：散步、找饭搭子、去图书馆换个座位、买杯热饮，或者给自己留一个不被打扰的晚上。\n\n这里不需要提供个人隐私，也不需要把情绪说得很完整。能留下一个小方法就很好。",
    author: {
      id: "u-lin",
      name: "匿名同学",
      initials: "洞",
      campus: "广外校园",
      verifiedLabel: "广外校园标识",
    },
    source: "校园树洞",
    tags: ["树洞", "考试周", "情绪"],
    likes: 0,
    commentsCount: 1,
    saves: 0,
    mediaType: "text",
    mediaPlaceholder: "树洞文字内容",
    createdAt: "12 分钟前",
    visualTone: "mint",
    comments: [
      {
        id: "comment-2-1",
        authorId: "u-lin",
        authorName: "林同学",
        authorInitials: "林",
        createdAt: "5 分钟前",
        text: "我会先去操场走两圈，再回来自习，状态会好一点。",
      },
    ],
  },
  {
    id: "3",
    kind: "post",
    title: "广外校园早八前的咖啡路线，哪家不用等太久？",
    excerpt: "从宿舍到教学楼一路试了三家，想整理一个早八补能地图，欢迎补充排队时间。",
    content:
      "这周连续三天早八，试了一条从宿舍到教学楼的咖啡路线。第一家香一点但排队久，第二家出杯快，第三家适合顺路拿。\n\n我想整理一个广外校园早八补能地图，最好能标出大概排队时间、适合赶课还是适合慢慢喝。大家如果有常去的窗口，也可以补充一下，不用写具体个人行程。",
    author: {
      id: "u-lin",
      name: "林同学",
      initials: "林",
      campus: "广外校园",
      verifiedLabel: "广外同学认证",
    },
    source: "校园同学圈",
    tags: ["校园", "咖啡", "早八"],
    likes: 0,
    commentsCount: 1,
    saves: 0,
    mediaType: "text",
    mediaPlaceholder: "文字帖子",
    createdAt: "20 分钟前",
    visualTone: "teal",
    comments: [
      {
        id: "comment-3-1",
        authorId: "u-chen",
        authorName: "陈同学",
        authorInitials: "陈",
        createdAt: "10 分钟前",
        text: "教学楼附近那家如果 7:50 前到，一般不用等太久。",
      },
    ],
  },
  {
    id: "4",
    kind: "post",
    title: "英语演讲课找一个互改稿子的搭子",
    excerpt: "每周二晚上线上互改 30 分钟，主要看逻辑和表达，不需要暴露真实信息。",
    content:
      "英语演讲课这周要交第二版稿子，想找一个同学每周二晚上互改 30 分钟。主要看结构、逻辑和表达，不需要交换真实姓名，也不需要加私人联系方式。\n\n如果你也在准备展示，可以先在站内私信沟通题目方向。希望节奏轻一点，互相指出三到五个最需要改的地方就好。",
    author: {
      id: "u-chen",
      name: "陈同学",
      initials: "陈",
      campus: "广外校园",
      verifiedLabel: "广外同学认证",
    },
    source: "英语口语练习圈",
    circleName: "英语口语练习圈",
    circleSlug: "language-partners",
    tags: ["语伴", "演讲", "互改"],
    likes: 0,
    commentsCount: 1,
    saves: 0,
    mediaType: "text",
    mediaPlaceholder: "语言学习文字帖",
    createdAt: "1 小时前",
    visualTone: "blue",
    comments: [
      {
        id: "comment-4-1",
        authorId: "u-lin",
        authorName: "林同学",
        authorInitials: "林",
        createdAt: "26 分钟前",
        text: "我也在准备展示，可以先互看大纲。",
      },
    ],
  },
  {
    id: "5",
    kind: "post",
    title: "期末复习计划表：把四门课拆到每天",
    excerpt: "做了一个清爽版复习节奏，适合还有两周但脑子有点乱的同学。",
    content:
      "还有两周考试，四门课堆在一起真的很容易乱。我把每门课拆成了知识点、练习题和复盘三块，再按每天能承受的量排了一版。\n\n这个方法不需要把每天塞满，反而要留出缓冲时间。广外校园图书馆自习的同学可以按自己的课程替换模块，重点是每天结束时知道明天该做什么。",
    author: {
      id: "u-lin",
      name: "林同学",
      initials: "林",
      campus: "广外校园",
      verifiedLabel: "广外同学认证",
    },
    source: "图书馆自习圈",
    circleName: "图书馆自习圈",
    circleSlug: "exam-library",
    tags: ["图书馆", "计划", "资料"],
    likes: 0,
    commentsCount: 1,
    saves: 0,
    mediaType: "image",
    mediaPlaceholder: "复习计划表图片占位",
    createdAt: "2 小时前",
    visualTone: "gold",
    comments: [
      {
        id: "comment-5-1",
        authorId: "u-chen",
        authorName: "陈同学",
        authorInitials: "陈",
        createdAt: "1 小时前",
        text: "这个拆法很有用，尤其是复盘那一栏。",
      },
    ],
  },
  {
    id: "6",
    kind: "post",
    title: "今晚有人一起去饭堂试新窗口吗？",
    excerpt: "预计 18:20 从图书馆出发，2 到 3 人就行，吃完各回各的。",
    content:
      "看到饭堂新开了一个窗口，想今晚 18:20 从图书馆出发试一下。2 到 3 人就行，吃饭节奏轻松一点，不需要交换私人联系方式。\n\n如果人满了就下次。建议先站内沟通，地点只约公共区域，不公开手机号和宿舍号。",
    author: {
      id: "u-wu",
      name: "吴同学",
      initials: "吴",
      campus: "广外校园",
      verifiedLabel: "广外校园标识",
    },
    source: "寻找搭子",
    circleName: "寻找搭子",
    circleSlug: "buddy",
    tags: ["饭搭子", "饭堂", "晚饭"],
    likes: 0,
    commentsCount: 1,
    saves: 0,
    mediaType: "image",
    mediaPlaceholder: "饭堂新窗口图片占位",
    createdAt: "3 小时前",
    visualTone: "coral",
    comments: [
      {
        id: "comment-6-1",
        authorId: "u-lin",
        authorName: "林同学",
        authorInitials: "林",
        createdAt: "40 分钟前",
        text: "如果是公共区域集合我可以考虑，想看一下菜单。",
      },
    ],
  },
  {
    id: "7",
    kind: "game",
    title: "周五晚轻松局，缺两个能语音的队友",
    excerpt: "只打娱乐，不接交易、不代练，输赢随缘，最好 22:00 前结束。",
    content:
      "周五晚上想开一局轻松五排，缺两个能语音的队友。只打娱乐，不接交易、不代练，不涉及账号买卖，也不要诱导私下转账。\n\n希望 22:00 前结束，输赢随缘，主要是放松一下。广外校园同学优先，方便之后在圈子里继续约。",
    author: {
      id: "u-wu",
      name: "吴同学",
      initials: "吴",
      campus: "广外校园",
      verifiedLabel: "广外校园标识",
    },
    source: "王者荣耀开黑圈",
    circleName: "王者荣耀开黑圈",
    circleSlug: "game-lobby",
    tags: ["游戏组队", "语音", "周五"],
    likes: 0,
    commentsCount: 1,
    saves: 0,
    mediaType: "video",
    mediaPlaceholder: "游戏组队视频占位",
    createdAt: "昨天",
    visualTone: "mint",
    comments: [
      {
        id: "comment-7-1",
        authorId: "u-chen",
        authorName: "陈同学",
        authorInitials: "陈",
        createdAt: "昨天",
        text: "休闲局可以，别太晚就行。",
      },
    ],
  },
  {
    id: "8",
    kind: "buddy",
    title: "今晚 19:00 广外校园图书馆，有人一起安静自习吗？",
    excerpt: "目标是把两章阅读和一份展示稿过完，不聊天也可以，结束后互相打个卡。",
    content:
      "今晚 19:00 想去广外校园图书馆自习，目标是把两章阅读和一份展示稿过完。可以不聊天，结束后互相打个卡就好。\n\n人数 1 到 2 位，地点只约公共区域。请不要公开手机号、宿舍号、身份证或精确住址，先站内私信确认即可。",
    author: {
      id: "u-chen",
      name: "陈同学",
      initials: "陈",
      campus: "广外校园",
      verifiedLabel: "广外同学认证",
    },
    source: "搭子",
    tags: ["学习搭子", "图书馆", "期末"],
    likes: 0,
    commentsCount: 1,
    saves: 0,
    mediaType: "image",
    mediaPlaceholder: "图书馆自习搭子封面占位",
    createdAt: "刚刚",
    visualTone: "teal",
    comments: [
      {
        id: "comment-8-1",
        authorId: "u-lin",
        authorName: "林同学",
        authorInitials: "林",
        createdAt: "刚刚",
        text: "可以安静自习，结束后互相打卡这个方式挺好。",
      },
    ],
  },
  {
    id: "9",
    kind: "market",
    title: "九成新英语专业参考书一组，广外校园可自提",
    excerpt: "只做信息展示和联系入口，不走平台支付，不担保。",
    content:
      "英语专业参考书一组，九成新，有几页轻微划线。适合下学期想提前看书的同学。广外校园内公共场所自提，平台不提供支付担保，也不介入线下交易。\n\n建议先站内私信确认书目和成色，不要提前转账，不要公开个人敏感信息。",
    author: {
      id: "u-chen",
      name: "陈同学",
      initials: "陈",
      campus: "广外校园",
      verifiedLabel: "广外同学认证",
    },
    source: "二手市场",
    circleName: "二手市场",
    circleSlug: "market",
    tags: ["二手书", "¥48", "可自提"],
    likes: 0,
    commentsCount: 1,
    saves: 0,
    mediaType: "image",
    mediaPlaceholder: "二手教材图片占位",
    createdAt: "2 小时前",
    visualTone: "blue",
    comments: [
      {
        id: "comment-9-1",
        authorId: "u-wu",
        authorName: "吴同学",
        authorInitials: "吴",
        createdAt: "1 小时前",
        text: "想看一下目录，方便的话站内发一下。",
      },
    ],
  },
  {
    id: "10",
    kind: "topic",
    title: "捡到一张校园卡，在北门快递点附近",
    excerpt: "已经做了隐私打码并交到值班室，请失主带学生证来领。",
    content:
      "下午在北门快递点附近捡到一张校园卡，已经做了姓名和学号隐私打码，并交到附近值班室。\n\n如果是你的卡，请带学生证或其他可证明身份的信息去认领。大家转发时也注意不要公开完整姓名、学号、手机号等敏感信息。",
    author: {
      id: "u-lin",
      name: "热心同学",
      initials: "拾",
      campus: "广外校园",
      verifiedLabel: "广外校园标识",
    },
    source: "失物招领互助",
    circleName: "失物招领互助",
    circleSlug: "lost-found",
    tags: ["急寻失主", "校园卡", "北门"],
    likes: 0,
    commentsCount: 1,
    saves: 0,
    mediaType: "image",
    mediaPlaceholder: "校园卡隐私打码占位",
    createdAt: "32 分钟前",
    visualTone: "blue",
    comments: [
      {
        id: "comment-10-1",
        authorId: "u-chen",
        authorName: "陈同学",
        authorInitials: "陈",
        createdAt: "20 分钟前",
        text: "可以同步发到失物招领互助圈，记得继续打码。",
      },
    ],
  },
];

export const buddyPosts: BuddyPost[] = [
  {
    id: "b-001",
    title: "图书馆三楼安静复习搭子",
    category: "学习",
    time: "周一至周四 19:00",
    location: "广外校园图书馆",
    lookingFor: "1-2 位能稳定出现的同学",
    authorId: "u-chen",
    authorName: "陈同学",
    auditStatus: "approved",
    tags: ["自习", "期末", "安静"],
  },
  {
    id: "b-002",
    title: "广外校园工作日午饭搭子",
    category: "饭搭子",
    time: "12:10 左右",
    location: "饭堂门口",
    lookingFor: "不挑食、能聊课程也能安静吃饭",
    authorId: "u-lin",
    authorName: "林同学",
    auditStatus: "approved",
    tags: ["午饭", "饭堂", "轻社交"],
  },
  {
    id: "b-003",
    title: "操场慢跑 3 公里",
    category: "运动",
    time: "周三 20:30",
    location: "广外校园操场",
    lookingFor: "配速随意，主要想坚持",
    authorId: "u-wu",
    authorName: "吴同学",
    auditStatus: "pending",
    tags: ["跑步", "运动", "校园"],
  },
];

export const marketItems: MarketItem[] = [
  {
    id: "m-001",
    detailId: "9",
    title: "九成新英语专业参考书一组",
    price: "¥48",
    condition: "九成新",
    category: "教材资料",
    campus: "广外校园",
    pickupSpot: "图书馆正门",
    sellerId: "u-chen",
    sellerName: "陈同学",
    sellerInitials: "陈",
    listedAt: "2 小时前",
    coverLabel: "英语参考书",
    coverTone: "blue",
    stats: { saves: 0, comments: 5 },
    auditStatus: "approved",
    tags: ["教材", "英语", "可自提"],
    visualTone: "blue",
  },
  {
    id: "m-002",
    detailId: "9",
    title: "宿舍小台灯，亮度可调",
    price: "¥25",
    condition: "八成新",
    category: "宿舍",
    campus: "广外校园",
    pickupSpot: "宿舍区门口",
    sellerId: "u-lin",
    sellerName: "林同学",
    sellerInitials: "林",
    listedAt: "今天 14:20",
    coverLabel: "宿舍台灯",
    coverTone: "gold",
    stats: { saves: 0, comments: 3 },
    auditStatus: "approved",
    tags: ["宿舍", "电器", "自提"],
    visualTone: "gold",
  },
  {
    id: "m-003",
    detailId: "9",
    title: "闲置折叠椅，适合阳台",
    price: "¥18",
    condition: "轻微使用痕迹",
    category: "生活",
    campus: "广外校园",
    pickupSpot: "北门附近",
    sellerId: "u-wu",
    sellerName: "吴同学",
    sellerInitials: "吴",
    listedAt: "昨天",
    coverLabel: "折叠椅",
    coverTone: "coral",
    stats: { saves: 0, comments: 2 },
    auditStatus: "pending",
    tags: ["生活用品", "椅子", "面交"],
    visualTone: "coral",
  },
  {
    id: "m-004",
    detailId: "9",
    title: "英语语言学概论教材，重点页有铅笔标注",
    price: "¥32",
    condition: "八成新",
    category: "教材资料",
    campus: "广外校园",
    pickupSpot: "图书馆正门",
    sellerId: "u-chen",
    sellerName: "陈同学",
    sellerInitials: "陈",
    listedAt: "12 分钟前",
    coverLabel: "语言学教材",
    coverTone: "blue",
    stats: { saves: 0, comments: 4 },
    auditStatus: "approved",
    tags: ["英语", "教材", "可自提"],
    visualTone: "blue",
  },
  {
    id: "m-005",
    detailId: "9",
    title: "四六级听力耳机，试音正常，附备用电池",
    price: "¥39",
    condition: "九成新",
    category: "数码",
    campus: "广外校园",
    pickupSpot: "教学楼附近",
    sellerId: "u-lin",
    sellerName: "林同学",
    sellerInitials: "林",
    listedAt: "30 分钟前",
    coverLabel: "听力耳机",
    coverTone: "mint",
    stats: { saves: 0, comments: 7 },
    auditStatus: "approved",
    tags: ["四六级", "耳机", "考试"],
    visualTone: "mint",
  },
  {
    id: "m-006",
    detailId: "9",
    title: "二手收纳盒一组，适合宿舍桌面整理",
    price: "¥16",
    condition: "轻微划痕",
    category: "宿舍",
    campus: "广外校园",
    pickupSpot: "北门自提",
    sellerId: "u-wu",
    sellerName: "吴同学",
    sellerInitials: "吴",
    listedAt: "1 小时前",
    coverLabel: "桌面收纳",
    coverTone: "teal",
    stats: { saves: 0, comments: 1 },
    auditStatus: "approved",
    tags: ["收纳", "宿舍", "低价"],
    visualTone: "teal",
  },
  {
    id: "m-007",
    detailId: "9",
    title: "新闻写作课程资料夹，含课堂整理提纲",
    price: "¥20",
    condition: "有笔记",
    category: "教材资料",
    campus: "广外校园",
    pickupSpot: "二饭门口",
    sellerId: "u-wu",
    sellerName: "吴同学",
    sellerInitials: "吴",
    listedAt: "今天 09:40",
    coverLabel: "课程资料",
    coverTone: "gold",
    stats: { saves: 0, comments: 6 },
    auditStatus: "approved",
    tags: ["课程", "资料", "新闻"],
    visualTone: "gold",
  },
  {
    id: "m-008",
    detailId: "9",
    title: "小米插线板，线长 1.8m，宿舍自用闲置",
    price: "¥22",
    condition: "八成新",
    category: "数码",
    campus: "广外校园",
    pickupSpot: "饭堂附近",
    sellerId: "u-chen",
    sellerName: "陈同学",
    sellerInitials: "陈",
    listedAt: "昨天",
    coverLabel: "插线板",
    coverTone: "mint",
    stats: { saves: 0, comments: 2 },
    auditStatus: "approved",
    tags: ["数码", "宿舍", "面交"],
    visualTone: "mint",
  },
  {
    id: "m-009",
    detailId: "9",
    title: "日语入门教材两本，适合选修课预习",
    price: "¥28",
    condition: "九成新",
    category: "教材资料",
    campus: "广外校园",
    pickupSpot: "图书馆侧门",
    sellerId: "u-lin",
    sellerName: "林同学",
    sellerInitials: "林",
    listedAt: "3 天前",
    coverLabel: "日语教材",
    coverTone: "coral",
    stats: { saves: 0, comments: 5 },
    auditStatus: "approved",
    tags: ["日语", "选修", "教材"],
    visualTone: "coral",
  },
];

export const conversations: Conversation[] = [
  {
    id: "c-001",
    personId: "u-chen",
    name: "陈同学",
    initials: "陈",
    lastMessage: "复习资料我晚点整理一个目录给你。",
    lastTime: "10:24",
    unread: 2,
    auditStatus: "approved",
    messages: [
      {
        id: "msg-001",
        from: "them",
        text: "你之前说的那门课资料还需要吗？",
        time: "10:18",
        auditStatus: "approved",
      },
      {
        id: "msg-002",
        from: "me",
        text: "需要，我主要想看复习框架，不用发敏感信息。",
        time: "10:20",
        auditStatus: "approved",
      },
      {
        id: "msg-003",
        from: "them",
        text: "复习资料我晚点整理一个目录给你。",
        time: "10:24",
        auditStatus: "pending",
      },
    ],
  },
  {
    id: "c-002",
    personId: "u-wu",
    name: "吴同学",
    initials: "吴",
    lastMessage: "周五那局我先占一个位置。",
    lastTime: "昨天",
    unread: 0,
    auditStatus: "approved",
    messages: [
      {
        id: "msg-004",
        from: "them",
        text: "周五那局我先占一个位置。",
        time: "昨天",
        auditStatus: "approved",
      },
    ],
  },
];

export const adminQueues = [
  { title: "待审核帖子", count: 12, note: "含资料、组队、闲置内容", tone: "teal" },
  { title: "待处理举报", count: 4, note: "优先处理私信和交易相关", tone: "coral" },
  { title: "圈子资料变更", count: 3, note: "圈子简介与公告更新", tone: "blue" },
  { title: "广告位申请预留", count: 0, note: "后期必须明确标注广告", tone: "gold" },
];

export const currentUserProfile = profiles.find((profile) => profile.id === DEFAULT_USER_ID) ?? profiles[0];

export function resolveUserProfile(profileId = getCurrentUserId()): Profile {
  const persistedUser = getAllUsers().find((user) => user.id === profileId);
  const persisted = persistedUser?.profile;
  const seeded = profiles.find((profile) => profile.id === profileId);
  const fallback = seeded ?? createDefaultProfile(
    profileId,
    persistedUser?.name || (profileId === "u-pending" ? "待认证同学" : "广外同学"),
    persistedUser?.handle || (profileId === "u-pending" ? "pending-campus" : profileId.replace(/^u-/, "student-")),
  );
  if (!persisted) return fallback;

  return {
    ...fallback,
    ...persisted,
    id: profileId,
    name: persisted.name || persistedUser?.name || fallback.name,
    nickname: persisted.nickname || persisted.name || persistedUser?.name || fallback.nickname,
    handle: persisted.handle || `@${persistedUser?.handle || fallback.handle.replace(/^@/, "")}`,
    initials: persisted.initials || (persisted.nickname || persisted.name || persistedUser?.name || fallback.name).slice(0, 1),
    badges: Array.isArray(persisted.badges) ? persisted.badges : fallback.badges,
    tags: Array.isArray(persisted.tags) ? persisted.tags : fallback.tags,
    identityTags: Array.isArray(persisted.identityTags) ? persisted.identityTags : fallback.identityTags,
    joinedCircleSlugs: Array.isArray(persisted.joinedCircleSlugs) ? persisted.joinedCircleSlugs : fallback.joinedCircleSlugs,
    publicPostIds: Array.isArray(persisted.publicPostIds) ? persisted.publicPostIds : fallback.publicPostIds,
    buddyPostIds: Array.isArray(persisted.buddyPostIds) ? persisted.buddyPostIds : fallback.buddyPostIds,
    marketItemIds: Array.isArray(persisted.marketItemIds) ? persisted.marketItemIds : fallback.marketItemIds,
    privacySettings: {
      ...fallback.privacySettings,
      ...(persisted.privacySettings ?? {}),
      fieldVisibility: {
        ...fallback.privacySettings.fieldVisibility,
        ...(persisted.privacySettings?.fieldVisibility ?? {}),
      },
    },
    stats: {
      ...fallback.stats,
      ...(persisted.stats ?? {}),
    },
  };
}

export function getPostDetailById(id: string) {
  return postDetails.find((post) => post.id === id);
}

export function getPostDetailStaticParams() {
  return postDetails.map((post) => ({ id: post.id }));
}

export function getCircleBySlug(slug: string) {
  return circles.find((circle) => circle.slug === slug);
}

export function getPostsByCircle(slug: string) {
  return posts.filter((post) => post.circleSlug === slug);
}

export function getProfileById(id: string) {
  return profiles.find((profile) => profile.id === id);
}

export function getPostsByAuthor(id: string) {
  return posts.filter((post) => post.authorId === id);
}

export function postToFeedItem(post: FeedPost): HomeFeedItem {
  return {
    id: `feed-${post.id}`,
    detailId: post.detailId,
    detailHref: `/posts/${post.detailId}`,
    kind: post.type === "组队" ? "game" : "post",
    title: post.title,
    excerpt: post.excerpt,
    source: post.circleName,
    sourceSlug: post.circleSlug,
    sourceType: "circle",
    authorId: post.authorId,
    authorName: post.authorName,
    authorInitials: post.authorName.slice(0, 1),
    campus: post.campus,
    createdAt: post.createdAt,
    tags: post.tags,
    auditStatus: post.auditStatus,
    visualTone: post.visualTone,
    meta: post.type,
    mediaType: post.type === "活动" ? "image" : post.type === "组队" ? "video" : "text",
    mediaPlaceholder:
      post.type === "活动"
        ? "广外校园活动照片占位"
        : post.type === "组队"
          ? "游戏组队视频占位"
          : "文字帖子",
    stats: post.stats,
  };
}
