export type RelationshipState =
  | "none"
  | "following"
  | "follows_you"
  | "mutual";

export function getRelationshipState({
  following,
  followsYou,
}: {
  following: boolean;
  followsYou: boolean;
}): RelationshipState {
  if (following && followsYou) return "mutual";
  if (following) return "following";
  if (followsYou) return "follows_you";
  return "none";
}

export function relationshipActionLabel(state: RelationshipState) {
  if (state === "mutual") return "互相关注";
  if (state === "following") return "已关注";
  return "关注";
}

export function relationshipHint(state: RelationshipState) {
  return state === "follows_you" ? "关注了你" : null;
}
