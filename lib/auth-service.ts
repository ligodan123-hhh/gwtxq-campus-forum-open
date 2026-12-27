"use client";

import {
  getAllUsers,
  getCurrentUserId,
  initializeDefaultUsers,
  logoutUser,
  registerUser,
  saveUsers,
  setCurrentUserId,
  type MockUser,
} from "@/lib/mock-data";

export const CAMPUS_EMAIL_DOMAINS = ["campus.gdufs.mock"];
const CODE_TTL_MS = 10 * 60 * 1000;
const MOCK_REGISTRATION_CHALLENGES_KEY = "gdufs-mock-registration-challenges-v1";

type MockRegistrationChallenge = {
  id: string;
  email: string;
  code: string;
  expiresAt: string;
  verifiedAt?: string;
};

function readRegistrationChallenges() {
  try {
    return JSON.parse(
      sessionStorage.getItem(MOCK_REGISTRATION_CHALLENGES_KEY) ?? "[]",
    ) as MockRegistrationChallenge[];
  } catch {
    return [];
  }
}

function saveRegistrationChallenges(challenges: MockRegistrationChallenge[]) {
  sessionStorage.setItem(
    MOCK_REGISTRATION_CHALLENGES_KEY,
    JSON.stringify(challenges.slice(-8)),
  );
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomSalt() {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
}

function randomCode() {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
}

async function hashPassword(password: string, salt: string) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", data)));
}

function isCampusEmail(email: string) {
  const domain = email.toLowerCase().split("@")[1] ?? "";
  return CAMPUS_EMAIL_DOMAINS.includes(domain);
}

export type LoginResult =
  | { ok: true; user: MockUser }
  | { ok: false; reason: "invalid" }
  | { ok: false; reason: "unverified"; email: string };
export type RegistrationStartResult =
  | { ok: true; email: string; challengeId: string; mockCode: string }
  | { ok: false; reason: "email" };
export type RegistrationCompleteResult =
  | { ok: true; user: MockUser }
  | { ok: false; reason: "challenge" | "email" | "handle" };

export const AuthService = {
  initialize() {
    initializeDefaultUsers();
  },

  currentAccount() {
    initializeDefaultUsers();
    return getAllUsers().find((user) => user.id === getCurrentUserId());
  },

  startRegistration(emailInput: string): RegistrationStartResult {
    initializeDefaultUsers();
    const email = emailInput.trim().toLowerCase();
    if (
      getAllUsers().some(
        (user) => user.email?.toLowerCase() === email,
      )
    ) {
      return { ok: false, reason: "email" };
    }
    const challenge: MockRegistrationChallenge = {
      id: crypto.randomUUID(),
      email,
      code: randomCode(),
      expiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    };
    saveRegistrationChallenges([
      ...readRegistrationChallenges(),
      challenge,
    ]);
    return {
      ok: true,
      email,
      challengeId: challenge.id,
      mockCode: challenge.code,
    };
  },

  verifyRegistration(emailInput: string, challengeId: string, code: string) {
    const email = emailInput.trim().toLowerCase();
    const challenges = readRegistrationChallenges();
    const challenge = challenges.find(
      (item) => item.id === challengeId && item.email === email,
    );
    if (
      !challenge ||
      challenge.code !== code.trim() ||
      Date.parse(challenge.expiresAt) < Date.now()
    ) {
      return false;
    }
    challenge.verifiedAt = new Date().toISOString();
    saveRegistrationChallenges(challenges);
    return true;
  },

  async completeRegistration(
    challengeId: string,
    input: { password: string; handle: string; name: string },
  ): Promise<RegistrationCompleteResult> {
    initializeDefaultUsers();
    const challenges = readRegistrationChallenges();
    const challenge = challenges.find((item) => item.id === challengeId);
    if (!challenge?.verifiedAt) return { ok: false, reason: "challenge" };
    const users = getAllUsers();
    const handle = input.handle.trim().toLowerCase();
    if (
      users.some((user) => user.email?.toLowerCase() === challenge.email)
    ) {
      return { ok: false, reason: "email" };
    }
    if (users.some((user) => user.handle.toLowerCase() === handle)) {
      return { ok: false, reason: "handle" };
    }
    const legacy = registerUser(handle, "", input.name.trim());
    if (!legacy) return { ok: false, reason: "handle" };
    const salt = randomSalt();
    const user: MockUser = {
      ...legacy,
      email: challenge.email,
      password: undefined,
      passwordSalt: salt,
      passwordHash: await hashPassword(input.password, salt),
      emailVerified: true,
      campusEmailVerified: isCampusEmail(challenge.email),
      campusAccessStatus: "unverified",
      identityVerifications: [],
      profile: { ...legacy.profile, verified: false },
    };
    saveUsers(getAllUsers().map((item) => (item.id === user.id ? user : item)));
    saveRegistrationChallenges(
      challenges.filter((item) => item.id !== challengeId),
    );
    setCurrentUserId(user.id);
    return { ok: true, user };
  },

  resendRegistration(
    emailInput: string,
    challengeId: string,
  ): RegistrationStartResult {
    const email = emailInput.trim().toLowerCase();
    const existing = readRegistrationChallenges().some(
      (item) => item.id === challengeId && item.email === email,
    );
    if (!existing) return { ok: false, reason: "email" };
    return this.startRegistration(email);
  },

  async login(identifier: string, password: string): Promise<LoginResult> {
    initializeDefaultUsers();
    const normalized = identifier.trim().toLowerCase();
    const users = getAllUsers();
    const user = users.find((item) => item.email?.toLowerCase() === normalized || item.handle.toLowerCase() === normalized);
    if (!user) return { ok: false, reason: "invalid" };

    let valid = false;
    if (user.passwordHash && user.passwordSalt) {
      valid = await hashPassword(password, user.passwordSalt) === user.passwordHash;
    } else {
      valid = user.password === password;
      if (valid) {
        const salt = randomSalt();
        user.passwordSalt = salt;
        user.passwordHash = await hashPassword(password, salt);
        user.password = undefined;
        saveUsers(users.map((item) => item.id === user.id ? user : item));
      }
    }
    if (!valid) return { ok: false, reason: "invalid" };
    if (user.emailVerified === false) {
      return { ok: false, reason: "unverified", email: user.email ?? normalized };
    }
    setCurrentUserId(user.id);
    return { ok: true, user };
  },

  verifyEmail(email: string, code: string) {
    const users = getAllUsers();
    const user = users.find((item) => item.email?.toLowerCase() === email.trim().toLowerCase());
    if (!user || user.verificationCode !== code.trim() || !user.verificationExpiresAt || Date.parse(user.verificationExpiresAt) < Date.now()) return false;
    const campusEmailVerified = isCampusEmail(email);
    const updated: MockUser = {
      ...user,
      emailVerified: true,
      campusEmailVerified,
      campusAccessStatus: user.campusAccessStatus ?? "unverified",
      identityVerifications: user.identityVerifications ?? [],
      verificationCode: undefined,
      verificationExpiresAt: undefined,
      profile: { ...user.profile, verified: false },
    };
    saveUsers(users.map((item) => item.id === user.id ? updated : item));
    setCurrentUserId(user.id);
    return true;
  },

  resendVerification(email: string) {
    initializeDefaultUsers();
    const users = getAllUsers();
    const user = users.find((item) => item.email?.toLowerCase() === email.trim().toLowerCase());
    if (!user || user.emailVerified) return null;
    const code = randomCode();
    saveUsers(users.map((item) => item.id === user.id ? { ...item, verificationCode: code, verificationExpiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString() } : item));
    return code;
  },

  requestPasswordReset(email: string) {
    initializeDefaultUsers();
    const users = getAllUsers();
    const user = users.find((item) => item.email?.toLowerCase() === email.trim().toLowerCase());
    if (!user) return null;
    const code = randomCode();
    saveUsers(users.map((item) => item.id === user.id ? { ...item, resetCode: code, resetExpiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString() } : item));
    return code;
  },

  async resetPassword(email: string, code: string, password: string) {
    const users = getAllUsers();
    const user = users.find((item) => item.email?.toLowerCase() === email.trim().toLowerCase());
    if (!user || user.resetCode !== code.trim() || !user.resetExpiresAt || Date.parse(user.resetExpiresAt) < Date.now()) return false;
    const salt = randomSalt();
    const updated = { ...user, password: undefined, passwordSalt: salt, passwordHash: await hashPassword(password, salt), resetCode: undefined, resetExpiresAt: undefined };
    saveUsers(users.map((item) => item.id === user.id ? updated : item));
    return true;
  },

  async changePassword(oldPassword: string, newPassword: string) {
    const account = this.currentAccount();
    if (!account) return false;
    const login = await this.login(account.email ?? account.handle, oldPassword);
    if (!login.ok) return false;
    const salt = randomSalt();
    const passwordHash = await hashPassword(newPassword, salt);
    const users = getAllUsers();
    saveUsers(users.map((item) => item.id === account.id ? { ...item, password: undefined, passwordSalt: salt, passwordHash } : item));
    return true;
  },

  logout() {
    sessionStorage.removeItem("gdufs-campus-onboarding");
    logoutUser();
  },
};
