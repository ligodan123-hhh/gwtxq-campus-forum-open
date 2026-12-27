import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import {
  EMPTY_CAMPUS_ADDRESS,
  EMPTY_PRIVATE_ADDRESS,
  EMPTY_PRIVATE_PROFILE_PAYLOAD,
  EMPTY_SOCIAL_ACCOUNTS,
  type CampusAddress,
  type PrivateAddress,
  type PrivateProfilePayloadV2,
  type SocialAccounts,
} from "@/lib/profile";

type EncryptedPrivateProfile = {
  encryptedPayload: string;
  iv: string;
  authTag: string;
  keyVersion: number;
};

function decodeConfiguredKey(value: string) {
  const trimmed = value.trim();
  if (/^[a-f\d]{64}$/i.test(trimmed)) return Buffer.from(trimmed, "hex");
  const decoded = Buffer.from(trimmed, "base64");
  if (decoded.length === 32) return decoded;
  throw new Error("PROFILE_PRIVATE_DATA_KEY_V1 必须是 32 字节的 base64 或 64 位十六进制密钥。");
}

function encryptionKey(version: number) {
  if (version !== 1) throw new Error(`不支持的私密资料密钥版本：${version}`);
  const configured = process.env.PROFILE_PRIVATE_DATA_KEY_V1;
  if (configured) return decodeConfiguredKey(configured);

  if (process.env.NODE_ENV === "production" || !["local", "local-test", "development", "test"].includes(process.env.APP_ENV ?? "")) {
    throw new Error("生产环境必须配置 PROFILE_PRIVATE_DATA_KEY_V1。");
  }

  // 本地与测试环境使用稳定派生密钥，避免重启后无法读取验收数据。
  return createHash("sha256")
    .update(
      `gdufs-private-profile:${process.env.LOCAL_SEED_PASSWORD ?? "local-development-only"}`,
    )
    .digest();
}

function additionalData(userId: string, version: number) {
  return Buffer.from(`gdufs-profile-private:${userId}:v${version}`, "utf8");
}

function normalizeLegacyAddress(value: unknown): PrivateAddress {
  const parsed = value && typeof value === "object"
    ? value as Partial<PrivateAddress>
    : {};
  return { ...EMPTY_PRIVATE_ADDRESS, ...parsed };
}

function campusAddressFromLegacy(address: PrivateAddress): CampusAddress {
  return {
    ...EMPTY_CAMPUS_ADDRESS,
    dormitoryOrBuilding:
      address.buildingOrDorm || address.streetOrCommunity || "",
    room: address.roomOrDoor || "",
    detail: address.note || "",
  };
}

export function normalizePrivateProfilePayload(
  value: unknown,
): PrivateProfilePayloadV2 {
  if (value && typeof value === "object" && "version" in value) {
    const parsed = value as Partial<PrivateProfilePayloadV2>;
    return {
      version: 2,
      campusAddress: {
        ...EMPTY_CAMPUS_ADDRESS,
        ...(parsed.campusAddress ?? {}),
      },
      socialAccounts: {
        ...EMPTY_SOCIAL_ACCOUNTS,
        ...(parsed.socialAccounts ?? {}),
      },
      legacyAddress: normalizeLegacyAddress(parsed.legacyAddress),
    };
  }

  const legacyAddress = normalizeLegacyAddress(value);
  return {
    version: 2,
    campusAddress: campusAddressFromLegacy(legacyAddress),
    socialAccounts: { ...EMPTY_SOCIAL_ACCOUNTS },
    legacyAddress,
  };
}

export function encryptPrivateProfile(
  userId: string,
  payload: PrivateProfilePayloadV2,
): EncryptedPrivateProfile {
  const keyVersion = 1;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(keyVersion), iv);
  cipher.setAAD(additionalData(userId, keyVersion));
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encryptedPayload = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
  ]);

  return {
    encryptedPayload: encryptedPayload.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    keyVersion,
  };
}

export function decryptPrivateProfile(
  userId: string,
  record: EncryptedPrivateProfile,
): PrivateProfilePayloadV2 {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(record.keyVersion),
    Buffer.from(record.iv, "base64"),
  );
  decipher.setAAD(additionalData(userId, record.keyVersion));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(record.encryptedPayload, "base64")),
    decipher.final(),
  ]).toString("utf8");
  return normalizePrivateProfilePayload(JSON.parse(plaintext));
}

export function encryptPrivateAddress(
  userId: string,
  address: PrivateAddress,
) {
  return encryptPrivateProfile(
    userId,
    normalizePrivateProfilePayload(address),
  );
}

export function decryptPrivateAddress(
  userId: string,
  record: EncryptedPrivateProfile,
) {
  return decryptPrivateProfile(userId, record).legacyAddress;
}

export function isPrivateAddressEmpty(address: PrivateAddress) {
  return Object.entries(address).every(
    ([key, value]) => key === "countryOrRegion" || !value.trim(),
  );
}

export function isCampusAddressEmpty(address: CampusAddress) {
  return Object.values(address).every((value) => !value.trim());
}

export function areSocialAccountsEmpty(accounts: SocialAccounts) {
  return Object.values(accounts).every((value) => !value.trim());
}

export function isPrivateProfileEmpty(payload: PrivateProfilePayloadV2) {
  return (
    isCampusAddressEmpty(payload.campusAddress) &&
    areSocialAccountsEmpty(payload.socialAccounts) &&
    isPrivateAddressEmpty(payload.legacyAddress)
  );
}

export function emptyPrivateProfilePayload(): PrivateProfilePayloadV2 {
  return {
    ...EMPTY_PRIVATE_PROFILE_PAYLOAD,
    campusAddress: { ...EMPTY_CAMPUS_ADDRESS },
    socialAccounts: { ...EMPTY_SOCIAL_ACCOUNTS },
    legacyAddress: { ...EMPTY_PRIVATE_ADDRESS },
  };
}
