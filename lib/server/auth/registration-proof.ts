import { randomBytes, timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";

import { hashSecret } from "@/lib/server/auth/password";
import { sessionCookieUsesSecureTransport } from "@/lib/server/auth/session";

export const REGISTRATION_PROOF_COOKIE = "gwtxq_registration_proof";
export const REGISTRATION_PROOF_TTL_MS = 20 * 60 * 1_000;

export function createRegistrationProof() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashSecret(token) };
}

export function registrationProofMatches(token: string, expectedHash: string) {
  const actual = Buffer.from(hashSecret(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function setRegistrationProofCookie(
  challengeId: string,
  token: string,
  expiresAt: Date,
) {
  (await cookies()).set(
    REGISTRATION_PROOF_COOKIE,
    `${challengeId}.${token}`,
    {
      httpOnly: true,
      secure: await sessionCookieUsesSecureTransport(),
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    },
  );
}

export async function readRegistrationProofCookie(challengeId: string) {
  const value = (await cookies()).get(REGISTRATION_PROOF_COOKIE)?.value ?? "";
  const separator = value.indexOf(".");
  if (separator < 1) return null;
  const storedChallengeId = value.slice(0, separator);
  const token = value.slice(separator + 1);
  if (storedChallengeId !== challengeId || !token) return null;
  return token;
}

export async function clearRegistrationProofCookie() {
  (await cookies()).delete(REGISTRATION_PROOF_COOKIE);
}
