import { eq } from "drizzle-orm";

import {
  createEmptyPrivateProfile,
  type PrivateProfileDetails,
  type PrivateProfilePayloadV2,
} from "@/lib/profile";
import {
  getDatabase,
  withDatabaseReadRetry,
} from "@/lib/server/db/client";
import { profilePrivateDetails } from "@/lib/server/db/schema";
import {
  decryptPrivateProfile,
  emptyPrivateProfilePayload,
  encryptPrivateProfile,
  isPrivateProfileEmpty,
} from "@/lib/server/profile-private-data";

export async function readPrivateProfilePayload(userId: string): Promise<{
  payload: PrivateProfilePayloadV2;
  updatedAt: string | null;
}> {
  const [record] = await withDatabaseReadRetry(() =>
    getDatabase()
      .select()
      .from(profilePrivateDetails)
      .where(eq(profilePrivateDetails.userId, userId))
      .limit(1),
  );

  return {
    payload: record
      ? decryptPrivateProfile(userId, record)
      : emptyPrivateProfilePayload(),
    updatedAt: record?.updatedAt?.toISOString() ?? null,
  };
}

export async function readPrivateProfileDetails(
  userId: string,
): Promise<PrivateProfileDetails> {
  const { payload, updatedAt } = await readPrivateProfilePayload(userId);
  return {
    address: payload.legacyAddress,
    campusAddress: payload.campusAddress,
    socialAccounts: payload.socialAccounts,
    updatedAt,
  };
}

export async function writePrivateProfilePayload(
  userId: string,
  payload: PrivateProfilePayloadV2,
) {
  if (isPrivateProfileEmpty(payload)) {
    await getDatabase()
      .delete(profilePrivateDetails)
      .where(eq(profilePrivateDetails.userId, userId));
    return createEmptyPrivateProfile();
  }

  const encrypted = encryptPrivateProfile(userId, payload);
  const now = new Date();
  await getDatabase()
    .insert(profilePrivateDetails)
    .values({
      userId,
      ...encrypted,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: profilePrivateDetails.userId,
      set: { ...encrypted, updatedAt: now },
    });

  return readPrivateProfileDetails(userId);
}
