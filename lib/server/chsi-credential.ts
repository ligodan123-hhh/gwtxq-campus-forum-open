import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";

import {
  isValidChsiCode,
  normalizeChsiCode,
} from "@/lib/chsi-code";

export { isValidChsiCode, normalizeChsiCode } from "@/lib/chsi-code";

export const CHSI_INSTITUTION = "广东外语外贸大学";
export const CHSI_OFFICIAL_VERIFICATION_URL =
  "https://www.chsi.com.cn/xlcx/bg.do";
export const CHSI_CREDENTIAL_TTL_MS = 14 * 24 * 60 * 60 * 1_000;
export const CHSI_RESOLVED_CLEAR_WINDOW_MS = 24 * 60 * 60 * 1_000;

type EncryptedChsiCredential = {
  encryptedCredential: string;
  iv: string;
  authTag: string;
  keyVersion: number;
  fingerprint: string;
};

function decodeMasterKey(value: string) {
  const trimmed = value.trim();
  if (/^[a-f\d]{64}$/i.test(trimmed)) return Buffer.from(trimmed, "hex");
  const decoded = Buffer.from(trimmed, "base64");
  if (decoded.length === 32) return decoded;
  throw new Error("CHSI 凭证加密基础密钥必须是 32 字节密钥。");
}
function masterKey() {
  const configured = process.env.PROFILE_PRIVATE_DATA_KEY_V1;
  if (configured) return decodeMasterKey(configured);
  if (process.env.NODE_ENV === "production" || !["local", "local-test", "development", "test"].includes(process.env.APP_ENV ?? "")) {
    throw new Error("生产环境必须配置 PROFILE_PRIVATE_DATA_KEY_V1。");
  }
  return createHash("sha256")
    .update(
      `gdufs-chsi-local-master:${process.env.LOCAL_SEED_PASSWORD ?? "local-development-only"}`,
    )
    .digest();
}

function purposeKey(purpose: "encryption" | "fingerprint", version = 1) {
  return createHmac("sha256", masterKey())
    .update(`gdufs-chsi:${purpose}:v${version}`)
    .digest();
}

function additionalData(requestId: string, version: number) {
  return Buffer.from(`gdufs-chsi-credential:${requestId}:v${version}`, "utf8");
}

export function fingerprintChsiCode(value: string) {
  const normalized = normalizeChsiCode(value);
  if (!isValidChsiCode(normalized)) throw new Error("chsi_code_invalid");
  return createHmac("sha256", purposeKey("fingerprint"))
    .update(normalized)
    .digest("hex");
}

export function encryptChsiCode(
  requestId: string,
  value: string,
): EncryptedChsiCredential {
  const normalized = normalizeChsiCode(value);
  if (!isValidChsiCode(normalized)) throw new Error("chsi_code_invalid");
  const keyVersion = 1;
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    purposeKey("encryption", keyVersion),
    iv,
  );
  cipher.setAAD(additionalData(requestId, keyVersion));
  const encryptedCredential = Buffer.concat([
    cipher.update(normalized, "utf8"),
    cipher.final(),
  ]);
  return {
    encryptedCredential: encryptedCredential.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    keyVersion,
    fingerprint: fingerprintChsiCode(normalized),
  };
}

export function decryptChsiCode(
  requestId: string,
  record: Pick<
    EncryptedChsiCredential,
    "encryptedCredential" | "iv" | "authTag" | "keyVersion"
  >,
) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    purposeKey("encryption", record.keyVersion),
    Buffer.from(record.iv, "base64"),
  );
  decipher.setAAD(additionalData(requestId, record.keyVersion));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const value = Buffer.concat([
    decipher.update(Buffer.from(record.encryptedCredential, "base64")),
    decipher.final(),
  ]).toString("utf8");
  if (!isValidChsiCode(value)) throw new Error("chsi_credential_corrupted");
  return value;
}
