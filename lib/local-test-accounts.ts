export type LocalTestCommunityAccountRole =
  | "user"
  | "circle_owner"
  | "circle_admin"
  | "entity_account";

export type LocalTestCommunityAccountDefinition = {
  id: string;
  email: string;
  handle: string;
  nickname: string;
  initials: string;
  bio: string;
  campusAccessStatus: "unverified" | "approved";
  expectedRole: LocalTestCommunityAccountRole;
  roleLabel: string;
};

export type LocalTestStaffAccountDefinition = {
  id: string;
  email: string;
  displayName: string;
  role: "owner" | "reviewer";
  roleLabel: string;
};

export const LOCAL_TEST_COMMUNITY_ACCOUNTS: readonly LocalTestCommunityAccountDefinition[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    email: "user@gdufs.local",
    handle: "local-user",
    nickname: "林同学",
    initials: "林",
    bio: "普通用户验收账号",
    campusAccessStatus: "unverified",
    expectedRole: "user",
    roleLabel: "普通用户",
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    email: "circle-owner@gdufs.local",
    handle: "circle-owner",
    nickname: "吴圈主",
    initials: "吴",
    bio: "圈主权限验收账号",
    campusAccessStatus: "approved",
    expectedRole: "circle_owner",
    roleLabel: "圈主",
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    email: "circle-admin@gdufs.local",
    handle: "circle-admin",
    nickname: "陈管理员",
    initials: "陈",
    bio: "圈子管理员权限验收账号",
    campusAccessStatus: "approved",
    expectedRole: "circle_admin",
    roleLabel: "圈子管理员",
  },
  {
    id: "10000000-0000-4000-8000-000000000004",
    email: "club@gdufs.local",
    handle: "campus-language-club",
    nickname: "校园语言文化社",
    initials: "语",
    bio: "以普通账号发布内容的校园社团认证账号",
    campusAccessStatus: "approved",
    expectedRole: "entity_account",
    roleLabel: "普通账号（社团认证）",
  },
] as const;

export const LOCAL_TEST_STAFF_ACCOUNTS: readonly LocalTestStaffAccountDefinition[] = [
  {
    id: "90000000-0000-4000-8000-000000000001",
    email: "reviewer@gdufs.local",
    displayName: "本地审核员",
    role: "reviewer",
    roleLabel: "审核员",
  },
  {
    id: "90000000-0000-4000-8000-000000000002",
    email: "admin@gdufs.local",
    displayName: "本地创始人",
    role: "owner",
    roleLabel: "创始人",
  },
] as const;

export const LOCAL_TEST_ACCOUNT_IDS = Object.fromEntries(
  LOCAL_TEST_COMMUNITY_ACCOUNTS.map((account) => [
    account.expectedRole,
    account.id,
  ]),
) as Record<LocalTestCommunityAccountRole, string>;

export const LOCAL_TEST_STAFF_ACCOUNT_IDS = Object.fromEntries(
  LOCAL_TEST_STAFF_ACCOUNTS.map((account) => [account.role, account.id]),
) as Record<LocalTestStaffAccountDefinition["role"], string>;
