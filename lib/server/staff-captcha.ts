import { randomBytes, randomUUID } from "node:crypto";

import { and, eq, gt, isNotNull, isNull, lte, or } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { hashSecret } from "@/lib/server/auth/password";
import { getDatabase } from "@/lib/server/db/client";
import { staffCaptchaChallenges } from "@/lib/server/db/schema";
import { testCodesEnabled } from "@/lib/server/test-mode";

export type StaffCaptchaPurpose = "login" | "privacy_access" | "runtime_change";

// Avoid visually similar pairs such as 2/Z, 5/S, 6/G and 8/B. The captcha is
// intended to stop automated submissions, not to test an operator's eyesight.
const CHARACTERS = "3479ACDEFHJKMNPQRTUVWXY";
const CAPTCHA_TTL_MS = 5 * 60 * 1000;

function captchaSecret() {
  const configured =
    process.env.STAFF_CAPTCHA_SECRET || process.env.AUTH_SECRET;
  if (configured) return configured;

  if ((process.env.APP_ENV ?? "development") === "production") {
    throw new Error(
      "生产环境必须配置 STAFF_CAPTCHA_SECRET 或 AUTH_SECRET。",
    );
  }

  return "gdufs-local-staff-captcha";
}

function answerHash(id: string, answer: string) {
  return hashSecret(`${captchaSecret()}:${id}:${answer.trim().toUpperCase()}`);
}

function randomAnswer(length = 5) {
  const bytes = randomBytes(length);
  return Array.from(bytes, (value) => CHARACTERS[value % CHARACTERS.length]).join(
    "",
  );
}

function captchaSvg(answer: string) {
  const noise = Array.from({ length: 7 }, (_, index) => {
    const bytes = randomBytes(4);
    const x1 = bytes[0] % 240;
    const y1 = bytes[1] % 72;
    const x2 = bytes[2] % 240;
    const y2 = bytes[3] % 72;
    return `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="hsl(${190 + index * 11} 45% 45% / .28)" stroke-width="1.2"/>`;
  }).join("");
  const letters = [...answer]
    .map((letter, index) => {
      const rotation = (randomBytes(1)[0] % 17) - 8;
      const y = 46 + (randomBytes(1)[0] % 9) - 4;
      return `<text x="${31 + index * 43}" y="${y}" transform="rotate(${rotation} ${31 + index * 43} ${y})">${letter}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="72" viewBox="0 0 240 72" role="img" aria-label="后台登录图形验证码"><rect width="240" height="72" rx="12" fill="#f1f5f9"/>${noise}<g fill="#0f172a" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="32" font-weight="800" letter-spacing="4">${letters}</g></svg>`;
}

export async function createStaffCaptcha(purpose: StaffCaptchaPurpose) {
  const id = randomUUID();
  const answer = randomAnswer();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CAPTCHA_TTL_MS);
  const db = getDatabase();
  await db
    .delete(staffCaptchaChallenges)
    .where(
      or(
        lte(staffCaptchaChallenges.expiresAt, now),
        isNotNull(staffCaptchaChallenges.usedAt),
      ),
    );
  await db.insert(staffCaptchaChallenges).values({
    id,
    purpose,
    answerHash: answerHash(id, answer),
    expiresAt,
  });
  const image = `data:image/svg+xml;base64,${Buffer.from(captchaSvg(answer)).toString("base64")}`;
  return {
    challengeId: id,
    image,
    expiresIn: CAPTCHA_TTL_MS / 1000,
    ...(testCodesEnabled() ? { testCode: answer } : {}),
  };
}

export async function consumeStaffCaptcha(input: {
  challengeId: string;
  answer: string;
  purpose: StaffCaptchaPurpose;
}) {
  const now = new Date();
  const [challenge] = await getDatabase()
    .update(staffCaptchaChallenges)
    .set({ usedAt: now })
    .where(
      and(
        eq(staffCaptchaChallenges.id, input.challengeId),
        eq(staffCaptchaChallenges.purpose, input.purpose),
        isNull(staffCaptchaChallenges.usedAt),
        gt(staffCaptchaChallenges.expiresAt, now),
      ),
    )
    .returning({ answerHash: staffCaptchaChallenges.answerHash });
  const correct =
    challenge?.answerHash === answerHash(input.challengeId, input.answer);
  if (!correct) {
    if (challenge)
      await getDatabase()
        .update(staffCaptchaChallenges)
        .set({ failed: true })
        .where(eq(staffCaptchaChallenges.id, input.challengeId));
    throw new ApiError(
      400,
      "invalid_staff_captcha",
      "图形验证码不正确或已过期，请刷新后重试。",
    );
  }
}
