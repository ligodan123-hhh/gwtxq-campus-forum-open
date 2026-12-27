import { and, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { z } from "zod";

import {
  createAdminListPage,
  parseAdminListPagination,
} from "@/lib/admin-pagination";
import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  profiles,
  chsiVerificationCredentials,
  organizations,
  users,
  verificationEvidence,
  verificationRequests,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("verification.review");
    const search = new URL(request.url).searchParams;
    const rawStatus = search.get("status");
    const status =
      rawStatus && rawStatus !== "all"
        ? z
            .enum([
              "draft",
              "pending",
              "needs_changes",
              "approved",
              "rejected",
              "revoked",
            ])
            .parse(rawStatus)
        : null;
    const query = (search.get("q") ?? "").trim();
    const { limit, offset } = parseAdminListPagination(search);
    const db = getDatabase();
    const rows = await db
      .select({
        request: verificationRequests,
        profile: profiles,
        user: users,
        organization: organizations,
        credential: {
          status: chsiVerificationCredentials.credentialStatus,
          expiresAt: chsiVerificationCredentials.expiresAt,
          encryptedCredential: chsiVerificationCredentials.encryptedCredential,
        },
      })
      .from(verificationRequests)
      .innerJoin(profiles, eq(profiles.userId, verificationRequests.userId))
      .innerJoin(users, eq(users.id, verificationRequests.userId))
      .leftJoin(organizations, eq(organizations.id, verificationRequests.organizationId))
      .leftJoin(
        chsiVerificationCredentials,
        eq(chsiVerificationCredentials.requestId, verificationRequests.id),
      )
      .where(
        and(
          status
            ? eq(
                verificationRequests.status,
                status,
              )
            : undefined,
          query
            ? or(
                ilike(profiles.nickname, `%${query}%`),
                ilike(users.handle, `%${query}%`),
                ilike(verificationRequests.college, `%${query}%`),
                ilike(verificationRequests.campusEmail, `%${query}%`),
                ilike(organizations.name, `%${query}%`),
              )
            : undefined,
        ),
      )
      .orderBy(
        desc(verificationRequests.createdAt),
        desc(verificationRequests.id),
      )
      .limit(limit + 1)
      .offset(offset);
    const page = createAdminListPage(rows, offset, limit);
    const ids = page.items.map(({ request: item }) => item.id);
    const evidenceCounts = ids.length
      ? await db
          .select({
            requestId: verificationEvidence.requestId,
            total: count(),
          })
          .from(verificationEvidence)
          .where(inArray(verificationEvidence.requestId, ids))
          .groupBy(verificationEvidence.requestId)
      : [];
    const evidenceByRequest = new Map(
      evidenceCounts.map((item) => [item.requestId, Number(item.total)]),
    );
    return {
      items: page.items.map(({ request: item, profile, user, organization, credential }) => ({
        ...item,
        organization: organization
          ? {
              id: organization.id,
              name: organization.name,
              slug: organization.slug,
            }
          : null,
        applicant: {
          id: user.id,
          handle: user.handle,
          nickname: profile.nickname,
          emailVerified: user.emailVerified,
          campusEmailVerified: user.campusEmailVerified,
        },
        evidenceCount: evidenceByRequest.get(item.id) ?? 0,
        credential: credential
          ? {
              status: credential.status,
              duplicateReview: credential.status === "duplicate_review",
              expiresAt: credential.expiresAt,
              available: Boolean(credential.encryptedCredential),
            }
          : null,
      })),
      nextCursor: page.nextCursor,
    };
  });
}
