import { notFound } from "next/navigation";

import { AnnouncementDetail } from "@/components/announcement-detail";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getAnnouncementArchiveItem } from "@/lib/server/announcements";

export default async function AnnouncementDetailPage(
  props: PageProps<"/announcements/[id]">,
) {
  const { id } = await props.params;
  const viewer = await requireCampusMember();
  const item = await getAnnouncementArchiveItem({
    announcementId: id,
    userId: viewer.user.id,
    verified: viewer.user.campusAccessStatus === "approved",
  });
  if (!item) notFound();
  return <AnnouncementDetail item={item} />;
}
