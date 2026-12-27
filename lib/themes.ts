import type { MembershipTier } from "@/lib/membership";

export const THEME_STORAGE_KEY = "gdufs-theme";
export const DEFAULT_THEME = "sunrise";

export const THEME_KEYS = [
  "sunrise",
  "night",
  "ocean",
  "kapok",
  "library",
  "jade",
  "violet",
  "citrus",
  "aurora",
  "ink",
] as const;

export type ThemeKey = (typeof THEME_KEYS)[number];
export type ThemeMode = "light" | "dark";
export type ThemeAccess = "standard" | "plus" | "pro";

export type ThemeOption = {
  key: ThemeKey;
  name: string;
  shortName: string;
  description: string;
  mode: ThemeMode;
  access: ThemeAccess;
  preview: [string, string, string];
};

export const themeOptions: ThemeOption[] = [
  { key: "sunrise", name: "广外晨光", shortName: "晨光", description: "纸面松绿的校园日常", mode: "light", access: "standard", preview: ["#f3f4ef", "#0f7a66", "#f5c243"] },
  { key: "night", name: "校园夜色", shortName: "夜色", description: "舒适低亮度的夜间模式", mode: "dark", access: "standard", preview: ["#121615", "#3cc2a6", "#e3b44c"] },
  { key: "ocean", name: "云山海风", shortName: "海风", description: "明亮通透的海蓝色调", mode: "light", access: "plus", preview: ["#f7fbff", "#2386c8", "#74c8e8"] },
  { key: "kapok", name: "木棉花开", shortName: "木棉", description: "温暖克制的木棉珊瑚色", mode: "light", access: "plus", preview: ["#fff9f6", "#d76755", "#f3aa72"] },
  { key: "library", name: "书页暖光", shortName: "书页", description: "安静柔和的阅读暖色", mode: "light", access: "plus", preview: ["#fffdf5", "#8d7545", "#d3a755"] },
  { key: "jade", name: "岭南青玉", shortName: "青玉", description: "沉静自然的青绿色调", mode: "light", access: "plus", preview: ["#f6fcf9", "#287d69", "#7bbd9f"] },
  { key: "violet", name: "紫荆清风", shortName: "紫荆", description: "轻盈柔和的紫蓝校园色", mode: "light", access: "plus", preview: ["#fbf9ff", "#7656b8", "#a99be4"] },
  { key: "citrus", name: "晴空柚子", shortName: "柚子", description: "明快但不刺眼的青橙色调", mode: "light", access: "plus", preview: ["#fbfdf8", "#318b82", "#e5a644"] },
  { key: "aurora", name: "极光漫游", shortName: "极光", description: "青紫渐变的深色创作主题", mode: "dark", access: "pro", preview: ["#10162d", "#36d2c1", "#9a7cff"] },
  { key: "ink", name: "墨蓝专注", shortName: "墨蓝", description: "低干扰、高对比的深色主题", mode: "dark", access: "pro", preview: ["#0d151b", "#79a9c5", "#d5b778"] },
];

export const themeMap = themeOptions.reduce(
  (acc, theme) => {
    acc[theme.key] = theme;
    return acc;
  },
  {} as Record<ThemeKey, ThemeOption>,
);

export function isThemeKey(value: string | null): value is ThemeKey {
  return Boolean(value && value in themeMap);
}

export function isThemeAvailable(theme: ThemeKey, tier: MembershipTier) {
  const access = themeMap[theme].access;
  if (access === "standard") return true;
  if (access === "plus") return tier === "plus" || tier === "pro";
  return tier === "pro";
}
