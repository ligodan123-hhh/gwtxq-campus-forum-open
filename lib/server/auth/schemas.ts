import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().email("请输入有效邮箱。" );
export const passwordSchema = z.string().min(8, "密码至少需要 8 位。" ).max(128, "密码过长。" );

export const registerSchema = z.object({
  email: emailSchema,
});

export const completeRegistrationSchema = z.object({
  challengeId: z.uuid(),
  password: passwordSchema,
  handle: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{2,23}$/, "用户名需为 3–24 位字母、数字、下划线或短横线。"),
  nickname: z.string().trim().min(1, "请输入昵称。" ).max(30, "昵称最多 30 个字符。"),
  // Mobile clients cannot carry the httpOnly registration-proof cookie, so the
  // verify step returns the proof token in its JSON body and it is echoed back
  // here. Web keeps using the cookie; this is only a fallback.
  proofToken: z.string().optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
});

export const verifySchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/, "请输入六位验证码。"),
  challengeId: z.uuid().optional(),
});
