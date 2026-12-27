export type CircleIdentityViewModel = {
  id: string;
  slug: string;
  name: string;
  avatarMediaId?: string | null;
  avatarUrl?: string | null;
};

export function circleInitials(name: string) {
  const normalized = name.trim();
  if (!normalized) return "圈";
  return Array.from(normalized).slice(0, 2).join("");
}
