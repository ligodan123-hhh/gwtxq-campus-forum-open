import type { Circle } from "@/lib/mock-data";

export type CirclePublishViewer = {
  id: string;
  joinedCircleSlugs: string[];
};

export type CirclePublishTarget = {
  id: string;
  slug: string;
  name: string;
  description: string;
  role: "圈主" | "管理员" | "成员";
  owned: boolean;
  avatarMediaId?: string | null;
  avatarUrl?: string | null;
};

function isOfficialCircle(circle: Circle) {
  return circle.type === "official" || circle.isOfficial === true || circle.access === "default";
}

export function canPublishToCircle(circle: Circle | undefined, viewer: CirclePublishViewer) {
  if (!circle || isOfficialCircle(circle) || circle.lifecycleStatus === "archived") return false;

  return Boolean(
    circle.ownerId === viewer.id ||
      circle.adminIds?.includes(viewer.id) ||
      viewer.joinedCircleSlugs.includes(circle.slug) ||
      circle.memberIds?.includes(viewer.id),
  );
}

export function toCirclePublishTarget(
  circle: Circle,
  viewer: CirclePublishViewer,
): CirclePublishTarget | null {
  if (!canPublishToCircle(circle, viewer)) return null;

  const owned = circle.ownerId === viewer.id;
  const role = owned ? "圈主" : circle.adminIds?.includes(viewer.id) ? "管理员" : "成员";

  return {
    id: circle.slug,
    slug: circle.slug,
    name: circle.name,
    description: circle.description,
    role,
    owned,
    avatarMediaId: circle.avatarMediaId ?? null,
    avatarUrl: circle.avatarUrl ?? null,
  };
}
