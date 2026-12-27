import { and, eq, gt, inArray, isNotNull, isNull, lte, ne, or } from "drizzle-orm";

import {
  identityLabel,
  identityShortLabel,
  isEntityIdentityType,
  primaryIdentityMark,
  type IdentityMarkViewModel,
  type IdentityType,
} from "@/lib/identity-recognition";
import {
  grantCertification,
  revokeCertification,
} from "@/lib/server/badge-engine";
import { getDatabase } from "@/lib/server/db/client";
import {
  identityClaims,
  organizations,
  users,
  verificationRequests,
} from "@/lib/server/db/schema";
import {
  recordIdentityGrowth,
  revokeGrowthBySource,
} from "@/lib/server/growth";

const badgeByIdentity: Partial<Record<IdentityType, string>> = {
  student: "campus-identity",
  alumni: "alumni-identity",
  staff: "staff-identity",
};

export function campusEmailDomains() {
  const configured = (process.env.CAMPUS_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (configured.length) return configured;
  return process.env.NODE_ENV === "production" ? [] : ["campus.gdufs.mock"];
}

export function isCampusEmail(email: string) {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return campusEmailDomains().includes(domain);
}

export async function hasActiveCampusIdentity(userId: string) {
  const [claim] = await getDatabase()
    .select({ id: identityClaims.id })
    .from(identityClaims)
    .where(
      and(
        eq(identityClaims.userId, userId),
        inArray(identityClaims.type, ["student", "alumni", "staff"]),
        eq(identityClaims.status, "active"),
        or(
          isNull(identityClaims.expiresAt),
          gt(identityClaims.expiresAt, new Date()),
        ),
      ),
    )
    .limit(1);
  return Boolean(claim);
}

export async function hasActiveStudentIdentity(userId: string) {
  const [claim] = await getDatabase()
    .select({ id: identityClaims.id })
    .from(identityClaims)
    .where(
      and(
        eq(identityClaims.userId, userId),
        eq(identityClaims.type, "student"),
        eq(identityClaims.status, "active"),
        or(
          isNull(identityClaims.expiresAt),
          gt(identityClaims.expiresAt, new Date()),
        ),
      ),
    )
    .limit(1);
  return Boolean(claim);
}

export async function approveIdentity(input: {
  userId: string;
  requestId: string;
  type: IdentityType;
  organizationId?: string | null;
  method: "campus_email" | "manual_document" | "school_sso" | "chsi_manual";
  reviewerStaffId?: string;
  expiresAt?: Date | null;
  reviewNote?: string;
}) {
  const db = getDatabase();
  const now = new Date();
  const legacyOrganizationId = isEntityIdentityType(input.type)
    ? input.organizationId ?? null
    : null;
  const legacyOrganizationClaim = Boolean(legacyOrganizationId);
  const claimId = await db.transaction(async (tx) => {
    await tx
      .update(verificationRequests)
      .set({
        status: "approved",
        verifiedAt: now,
        decidedAt: now,
        reviewerId: null,
        reviewerStaffId: input.reviewerStaffId,
        reviewNote: input.reviewNote ?? "",
        expiresAt: input.expiresAt ?? null,
        revokedAt: null,
        updatedAt: now,
      })
      .where(eq(verificationRequests.id, input.requestId));

    const [claim] = await tx
      .insert(identityClaims)
      .values({
        userId: legacyOrganizationClaim ? null : input.userId,
        organizationId: legacyOrganizationId,
        type: input.type,
        requestId: input.requestId,
        status: "active",
        primary: !legacyOrganizationClaim,
        grantedAt: now,
        expiresAt: input.expiresAt ?? null,
      })
      .onConflictDoUpdate({
        target: identityClaims.requestId,
        set: {
          status: "active",
          primary: !legacyOrganizationClaim,
          expiresAt: input.expiresAt ?? null,
          revokedAt: null,
          updatedAt: now,
        },
      })
      .returning({ id: identityClaims.id });
    if (!claim) throw new Error("identity_claim_not_created");

    if (legacyOrganizationClaim) {
      await tx
        .update(organizations)
        .set({ status: "active", updatedAt: now })
        .where(eq(organizations.id, legacyOrganizationId!));
    } else {
      const activeClaims = await tx
        .select({ id: identityClaims.id, type: identityClaims.type })
        .from(identityClaims)
        .where(
          and(
            eq(identityClaims.userId, input.userId),
            eq(identityClaims.status, "active"),
          ),
        );
      const preferred = [
        "staff",
        "student",
        "alumni",
        "institution",
        "organization",
        "campus_service",
      ]
        .map((type) => activeClaims.find((item) => item.type === type))
        .find(Boolean);
      await tx
        .update(identityClaims)
        .set({ primary: false, updatedAt: now })
        .where(eq(identityClaims.userId, input.userId));
      if (preferred)
        await tx
          .update(identityClaims)
          .set({ primary: true, updatedAt: now })
          .where(eq(identityClaims.id, preferred.id));
      await tx
        .update(users)
        .set({
          campusAccessStatus: "approved",
          campusEmailVerified:
            input.type === "student" && input.method === "campus_email"
              ? true
              : undefined,
          updatedAt: now,
        })
        .where(eq(users.id, input.userId));
      const badgeId = badgeByIdentity[input.type];
      if (badgeId)
        await grantCertification({
          userId: input.userId,
          badgeIds: [badgeId],
          eventKey: `verification:${input.requestId}:approved`,
          sourceType: "identity",
          sourceId: claim.id,
          actorId: undefined,
          expiresAt: input.expiresAt ?? null,
          db: tx,
          notify: false,
        });
    }
    return claim.id;
  });
  if (!legacyOrganizationClaim)
    await recordIdentityGrowth(input.userId, claimId);
  return claimId;
}

export async function revokeIdentity(input: {
  userId: string;
  requestId: string;
  actorStaffId?: string;
  reason: string;
}) {
  const db = getDatabase();
  const now = new Date();
  const [requestRow] = await db
    .select()
    .from(verificationRequests)
    .where(eq(verificationRequests.id, input.requestId))
    .limit(1);
  if (!requestRow) throw new Error("verification_not_found");
  const [claim] = await db
    .select()
    .from(identityClaims)
    .where(eq(identityClaims.requestId, input.requestId))
    .limit(1);

  await db.transaction(async (tx) => {
    await tx
      .update(verificationRequests)
      .set({
        status: "revoked",
        revokedAt: now,
        decidedAt: now,
        reviewerId: null,
        reviewerStaffId: input.actorStaffId,
        reviewNote: input.reason,
        updatedAt: now,
      })
      .where(eq(verificationRequests.id, input.requestId));
    if (claim)
      await tx
        .update(identityClaims)
        .set({
          status: "revoked",
          primary: false,
          revokedAt: now,
          updatedAt: now,
        })
        .where(eq(identityClaims.id, claim.id));

    if (isEntityIdentityType(requestRow.type) && requestRow.organizationId) {
      if (requestRow.organizationId)
        await tx
          .update(organizations)
          .set({ status: "revoked", updatedAt: now })
          .where(eq(organizations.id, requestRow.organizationId));
      return;
    }

    const remaining = await tx
      .select({
        id: identityClaims.id,
        type: identityClaims.type,
        method: verificationRequests.method,
      })
      .from(identityClaims)
      .innerJoin(
        verificationRequests,
        eq(verificationRequests.id, identityClaims.requestId),
      )
      .where(
        and(
          eq(identityClaims.userId, input.userId),
          eq(identityClaims.status, "active"),
          claim ? ne(identityClaims.id, claim.id) : undefined,
        ),
      );
    const preferred = [
      "staff",
      "student",
      "alumni",
      "institution",
      "organization",
      "campus_service",
    ]
      .map((type) => remaining.find((item) => item.type === type))
      .find(Boolean);
    await tx
      .update(identityClaims)
      .set({ primary: false, updatedAt: now })
      .where(eq(identityClaims.userId, input.userId));
    if (preferred)
      await tx
        .update(identityClaims)
        .set({ primary: true, updatedAt: now })
        .where(eq(identityClaims.id, preferred.id));
    await tx
      .update(users)
      .set({
        campusAccessStatus: remaining.length ? "approved" : "revoked",
        campusEmailVerified: remaining.some(
          (item) => item.type === "student" && item.method === "campus_email",
        ),
        updatedAt: now,
      })
      .where(eq(users.id, input.userId));
    const badgeId = badgeByIdentity[requestRow.type];
    if (
      badgeId &&
      !remaining.some((item) => item.type === requestRow.type)
    )
      await revokeCertification(input.userId, [badgeId], tx, {
        actorId: undefined,
        reason: input.reason,
        sourceId: claim?.id,
      });
  });
  if (claim)
    await revokeGrowthBySource({
      sourceType: "identity_claim",
      sourceId: claim.id,
      reason: input.reason,
    });
}

export async function approveCampusIdentity(input: {
  userId: string;
  requestId: string;
  method: "campus_email" | "manual_document" | "school_sso" | "chsi_manual";
}) {
  return approveIdentity({ ...input, type: "student" });
}

export async function syncCampusIdentityAfterRevocation(input: {
  userId: string;
  requestId: string;
}) {
  return revokeIdentity({
    ...input,
    reason: "对应学生身份认证已撤销",
  });
}

export async function getPublicIdentitySummary(userIds: string[]) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return new Map<string, IdentityMarkViewModel | null>();
  await expireUserIdentityClaims(ids);
  const db = getDatabase();
  const claims = await db
    .select()
    .from(identityClaims)
    .where(
      and(
        inArray(identityClaims.userId, ids),
        eq(identityClaims.status, "active"),
      ),
    );
  return new Map(
    ids.map((id) => {
      const mark = primaryIdentityMark(
        claims
          .filter((claim) => claim.userId === id)
          .map((claim) => ({
            type: claim.type,
            status: claim.status,
            userId: claim.userId,
            organizationId: claim.organizationId,
          })),
      );
      return [id, mark] as const;
    }),
  );
}

export async function readIdentityOverview(userId: string) {
  await expireUserIdentityClaims([userId]);
  const db = getDatabase();
  const [claims, requests] = await Promise.all([
    db
      .select()
      .from(identityClaims)
      .where(eq(identityClaims.userId, userId)),
    db
      .select()
      .from(verificationRequests)
      .where(eq(verificationRequests.userId, userId)),
  ]);
  return {
    primary: primaryIdentityMark(
      claims.map((claim) => ({
        type: claim.type,
        status: claim.status,
        userId: claim.userId,
        organizationId: claim.organizationId,
      })),
    ),
    claims: claims.map((claim) => ({
      ...claim,
      label: identityLabel(claim.type),
      shortLabel: identityShortLabel(claim.type),
    })),
    requests,
  };
}

export async function expireUserIdentityClaims(userIds: string[], now = new Date()) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return 0;
  const db = getDatabase();
  const expired = await db
    .select({ id: identityClaims.id, userId: identityClaims.userId })
    .from(identityClaims)
    .where(
      and(
        inArray(identityClaims.userId, ids),
        eq(identityClaims.status, "active"),
        isNotNull(identityClaims.expiresAt),
        lte(identityClaims.expiresAt, now),
      ),
    );
  if (!expired.length) return 0;
  await db
    .update(identityClaims)
    .set({ status: "expired", primary: false, updatedAt: now })
    .where(inArray(identityClaims.id, expired.map((item) => item.id)));
  for (const userId of [...new Set(expired.map((item) => item.userId).filter((id): id is string => Boolean(id)))]) {
    const remaining = await db
      .select({ id: identityClaims.id, type: identityClaims.type, method: verificationRequests.method })
      .from(identityClaims)
      .innerJoin(verificationRequests, eq(verificationRequests.id, identityClaims.requestId))
      .where(and(eq(identityClaims.userId, userId), eq(identityClaims.status, "active")));
    const preferred = ["staff", "student", "alumni"]
      .map((type) => remaining.find((item) => item.type === type))
      .find(Boolean);
    await db
      .update(identityClaims)
      .set({ primary: false, updatedAt: now })
      .where(eq(identityClaims.userId, userId));
    if (preferred)
      await db.update(identityClaims).set({ primary: true, updatedAt: now }).where(eq(identityClaims.id, preferred.id));
    await db
      .update(users)
      .set({
        campusAccessStatus: remaining.length ? "approved" : "revoked",
        campusEmailVerified: remaining.some((item) => item.type === "student" && item.method === "campus_email"),
        updatedAt: now,
      })
      .where(eq(users.id, userId));
  }
  for (const claim of expired)
    await revokeGrowthBySource({ sourceType: "identity_claim", sourceId: claim.id, reason: "身份认证有效期已结束" });
  return expired.length;
}

export async function expireOrganizationIdentityClaims(organizationId: string, now = new Date()) {
  const db = getDatabase();
  const expired = await db
    .update(identityClaims)
    .set({ status: "expired", primary: false, updatedAt: now })
    .where(
      and(
        eq(identityClaims.organizationId, organizationId),
        eq(identityClaims.status, "active"),
        isNotNull(identityClaims.expiresAt),
        lte(identityClaims.expiresAt, now),
      ),
    )
    .returning({ id: identityClaims.id });
  if (!expired.length) return 0;
  const [remaining] = await db
    .select({ id: identityClaims.id })
    .from(identityClaims)
    .where(and(eq(identityClaims.organizationId, organizationId), eq(identityClaims.status, "active")))
    .limit(1);
  if (!remaining)
    await db.update(organizations).set({ status: "revoked", updatedAt: now }).where(eq(organizations.id, organizationId));
  return expired.length;
}
