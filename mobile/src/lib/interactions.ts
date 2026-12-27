import { postsApi } from "@/api/endpoints";

/**
 * Interaction helpers shared by the feed and detail screens.
 *
 * Kept outside React so both can call the same optimistic path and the server
 * contract lives in exactly one place.
 */

export async function togglePostLike(postId: string, active: boolean) {
  return postsApi.like(postId, active);
}

export async function togglePostSave(postId: string, active: boolean) {
  return postsApi.save(postId, active);
}
