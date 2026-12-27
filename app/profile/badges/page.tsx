import { redirect } from "next/navigation";

export default async function LegacyPublicBadgeWallPage({
  searchParams,
}: {
  searchParams: Promise<{ userId?: string }>;
}) {
  const { userId } = await searchParams;
  redirect(userId ? `/profile/${userId}/badges` : "/me/badges");
}
