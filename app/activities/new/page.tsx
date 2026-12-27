import { ActivityCompose } from "@/components/activity-compose";
import { requireVerifiedAccountOrRedirect } from "@/lib/server/auth/session";

export const dynamic = "force-dynamic";

export default async function NewActivityPage() {
  await requireVerifiedAccountOrRedirect("/activities/new");
  return <ActivityCompose />;
}