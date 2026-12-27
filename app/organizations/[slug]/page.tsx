import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";

import { isDatabaseConfigured } from "@/lib/server/db/client";
import { getDatabase } from "@/lib/server/db/client";
import { organizations } from "@/lib/server/db/schema";

type OrganizationPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; manage?: string }>;
};

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function OrganizationPage({ params }: OrganizationPageProps) {
  const { slug } = await params;
  if (!isDatabaseConfigured()) redirect("/me");
  const [legacy] = await getDatabase()
    .select({ ownerId: organizations.createdBy })
    .from(organizations)
    .where(and(eq(organizations.slug, slug), isNull(organizations.deletedAt)))
    .limit(1);
  redirect(legacy ? `/profile/${legacy.ownerId}` : "/me");
}
